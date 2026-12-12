#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
花花Bot 聊天代理
--------------------------------
浏览器 → 本代理 → AstrBot 的 POST /api/v1/chat

为什么要有它：
  AstrBot 的 API Key（abk_xxx）必须保密，绝不能写进网页；
  这个代理把 Key 存在服务器本地，替浏览器转发请求。
  它还负责限流、长度限制、跨域控制。

只需 Python 3.8+，不依赖任何第三方库。

用法：
  python chat_proxy.py                 # 读取同目录 config.json
  python chat_proxy.py --debug         # 额外打印 AstrBot 原始返回，便于排查

接口：
  POST /api/chat    {"message": "...", "session_id": "...", "username": "..."}
                    → {"reply": "...", "session_id": "..."}
  GET  /api/health  → {"ok": true, ...}
"""

import argparse
import json
import re
import os
import sys
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULTS = {
    "stream": False,  # 关掉流式，才能拿到分段消息、剔除思考内容
    # AstrBot WebUI 地址（通常就在同一台机器上）
    "astrbot_base": "http://127.0.0.1:6185",
    # 在 AstrBot WebUI「设置 → OpenAPI」里创建的 API Key，需要 chat 权限
    "api_key": "",
    # 本代理监听地址；只给本机 IIS 反代用就是 127.0.0.1，要直接对外就写 0.0.0.0
    "listen_host": "127.0.0.1",
    "listen_port": 8080,
    # 允许的网页来源。用 IIS 反代时同源，留空即可；直接开端口时填 http://你的IP 或 *
    "allowed_origins": [],
    # 简单限流：每个 IP 在 window_seconds 内最多 max_requests 次
    "rate_limit": {"window_seconds": 300, "max_requests": 20},
    "max_message_chars": 500,
    # 上游超时（秒）
    "timeout": 90,
}


def load_config(path: Path) -> dict:
    cfg = json.loads(json.dumps(DEFAULTS))
    if path.exists():
        try:
            user = json.loads(path.read_text(encoding="utf-8"))
            for k, v in user.items():
                if isinstance(v, dict) and isinstance(cfg.get(k), dict):
                    cfg[k].update(v)
                else:
                    cfg[k] = v
        except Exception as exc:  # noqa: BLE001
            print(f"[warn] 读取 {path.name} 失败：{exc}，使用默认配置", flush=True)

    # 环境变量优先级最高，方便用服务方式启动时注入
    cfg["api_key"] = os.environ.get("ASTRBOT_API_KEY", cfg["api_key"]).strip()
    cfg["astrbot_base"] = os.environ.get("ASTRBOT_BASE", cfg["astrbot_base"]).rstrip("/")
    cfg["listen_port"] = int(os.environ.get("PROXY_PORT", cfg["listen_port"]))
    cfg["listen_host"] = os.environ.get("PROXY_HOST", cfg["listen_host"])
    return cfg


def merge_chunks(chunks) -> str:
    """把若干段文本合并成完整回复。

    AstrBot 的 SSE 有两种可能的形态：
      * 增量式：每帧只带新增的几个字
      * 累积式：每帧带「到目前为止的全文」
    这里两种都能处理，不会出现重复内容。
    """
    acc = ""
    for t in chunks:
        if not t:
            continue
        if not acc:
            acc = t
            continue
        if t == acc:
            continue  # 完全重复
        if t.startswith(acc):
            acc = t  # 累积式：直接用更长的这份替换
            continue
        if acc.endswith(t):
            continue  # 增量式里的重复尾巴
        acc += t
    return acc


# 推理 / 思考过程的字段名与消息类型，取正文时要跳过
# AstrBot 的思考段是 {"type": "think", "think": "..."}，OpenAI 风格是 reasoning_content
REASONING_KEYS = ("reasoning", "reasoning_content", "thought", "thinking", "think", "cot")
REASONING_TYPES = ("reasoning", "thinking", "think", "thought", "cot", "analysis")


def is_reasoning(obj) -> bool:
    """判断这一帧是不是模型的思考过程（而不是给用户的回复）。"""
    if not isinstance(obj, dict):
        return False
    kind = str(obj.get("type") or "").strip().lower()
    if kind in REASONING_TYPES:
        return True
    # OpenAI 风格：同时有 reasoning_content 和 content 时，正文用 content
    for key in REASONING_KEYS:
        if key in obj and not str(obj.get("content") or "").strip():
            return True
    return False


# AstrBot 把思考段拼成文本时，会带这样的前缀：「🤗 思考: ...」，后面跟一条分隔线
THINK_LABEL = re.compile(
    r"^\s*(?:[\U0001F300-\U0001FAFF\u2600-\u27BF\uFE0F]\s*)?"
    r"(?:思考|思维链|thinking|reasoning|thought)\s*[:：]",
    re.IGNORECASE,
)
SEPARATOR_LINE = re.compile(r"^[-_*=—–]{2,}$")


def strip_thinking(text: str) -> str:
    """把拼进正文里的思考段切掉。"""
    if not text:
        return text

    lines = text.splitlines()
    label_at = None
    # 只在开头几行里找，避免误伤正文中提到的「思考」
    for i in range(min(len(lines), 5)):
        if THINK_LABEL.match(lines[i]):
            label_at = i
            break
    if label_at is None:
        return text.strip()

    # 优先用分隔线判断思考段结束位置
    end = None
    for j in range(label_at + 1, len(lines)):
        if SEPARATOR_LINE.match(lines[j].strip()):
            end = j + 1
            break

    # 没有分隔线就退到第一个空行之后
    if end is None:
        blank = next((j for j in range(label_at + 1, len(lines)) if not lines[j].strip()), None)
        end = (blank + 1) if blank is not None else len(lines)

    return "\n".join(lines[end:]).strip()


def extract_text(payload) -> str:
    """从 AstrBot 返回的任意结构里尽力取出文本。"""
    if payload is None:
        return ""
    if isinstance(payload, str):
        return payload
    if isinstance(payload, list):
        return "".join(extract_text(x) for x in payload)
    if isinstance(payload, dict):
        if is_reasoning(payload):
            return ""
        # 常见的纯文本字段，按优先级尝试（不含思考类字段）
        for key in ("reply", "text", "content", "message", "answer", "delta", "data"):
            if key in payload:
                got = extract_text(payload[key])
                if got:
                    return got
        # 消息段数组：[{type: "plain", text: "..."}]
        if payload.get("type") == "plain" and isinstance(payload.get("text"), str):
            return payload["text"]
    return ""


class RateLimiter:
    def __init__(self, window: int, limit: int):
        self.window = window
        self.limit = limit
        self.hits: dict[str, list[float]] = {}

    def allow(self, key: str) -> bool:
        now = time.time()
        bucket = [t for t in self.hits.get(key, []) if now - t < self.window]
        if len(bucket) >= self.limit:
            self.hits[key] = bucket
            return False
        bucket.append(now)
        self.hits[key] = bucket
        # 顺手清理过大的字典
        if len(self.hits) > 5000:
            for k in [k for k, v in self.hits.items() if not v or now - v[-1] > self.window]:
                self.hits.pop(k, None)
        return True


class Handler(BaseHTTPRequestHandler):
    server_version = "HuahuaChatProxy/1.0"
    config: dict = DEFAULTS
    limiter: RateLimiter = RateLimiter(300, 20)
    debug: bool = False

    # ---------- 工具 ----------
    def log_message(self, fmt, *args):  # 精简日志
        sys.stdout.write("%s - %s\n" % (self.address_string(), fmt % args))

    def _origin(self) -> str:
        return self.headers.get("Origin", "") or ""

    def _cors(self):
        origins = self.config.get("allowed_origins") or []
        origin = self._origin()
        if not origins:
            return
        allow = "*" if "*" in origins else (origin if origin in origins else "")
        if origin and not allow:
            print(f"[cors] 来源不在白名单，已拒绝：{origin}（当前白名单：{origins}）", flush=True)
        if allow:
            self.send_header("Access-Control-Allow-Origin", allow)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
            self.send_header("Access-Control-Max-Age", "86400")

    def _json(self, code: int, obj: dict):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def _client_ip(self) -> str:
        fwd = self.headers.get("X-Forwarded-For", "")
        if fwd:
            return fwd.split(",")[0].strip()
        return self.client_address[0]

    def _limit_key(self, ip: str, username: str) -> str:
        """限流标识。
        经 IIS 反向代理时所有请求的来源都是 127.0.0.1，
        这时退化成按「用户名（每个浏览器一个 UUID）」限流，避免全站共用一份额度。
        """
        if ip in ("127.0.0.1", "::1", "localhost"):
            return "local:" + (username or "anonymous")
        return ip

    # ---------- 路由 ----------
    def do_OPTIONS(self):  # noqa: N802
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):  # noqa: N802
        if self.path.split("?")[0] == "/api/health":
            cfg = self.config
            self._json(
                200,
                {
                    "ok": True,
                    "upstream": cfg["astrbot_base"],
                    "key_configured": bool(cfg.get("api_key")),
                    "allowed_origins": cfg.get("allowed_origins") or [],
                    "time": int(time.time()),
                },
            )
            return
        self._json(404, {"error": "not found"})

    def do_POST(self):  # noqa: N802
        if self.path.split("?")[0] != "/api/chat":
            self._json(404, {"error": "not found"})
            return

        ip = self._client_ip()

        cfg = self.config
        if not cfg.get("api_key"):
            self._json(500, {"error": "代理还没有配置 AstrBot 的 API Key"})
            return

        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0 or length > 64 * 1024:
            self._json(400, {"error": "请求体为空或过大"})
            return

        raw_body = self.rfile.read(length)
        try:
            text_body = raw_body.decode("utf-8")
        except UnicodeDecodeError:
            self._json(
                400,
                {
                    "error": "请求体不是 UTF-8 编码。"
                    "用 PowerShell 测试时请先转成 UTF-8 字节，否则中文会变成问号。"
                },
            )
            return
        try:
            payload = json.loads(text_body)
        except Exception:  # noqa: BLE001
            self._json(400, {"error": "请求体不是合法 JSON"})
            return

        message = payload.get("message")
        if not isinstance(message, str) or not message.strip():
            self._json(400, {"error": "message 不能为空"})
            return
        message = message.strip()
        if len(message) > cfg["max_message_chars"]:
            self._json(400, {"error": f"消息最多 {cfg['max_message_chars']} 个字"})
            return

        username = payload.get("username") or "web-guest"
        session_id = payload.get("session_id") or ""
        if not isinstance(username, str) or not username.strip():
            username = "web-guest"

        if not self.limiter.allow(self._limit_key(ip, username)):
            self._json(429, {"error": "消息发送太频繁了，休息一下再来吧"})
            return

        upstream_body = {
            "username": username[:64],
            "message": message,
            # 非流式优先：能拿到「分段消息」，可以准确剔除 think 段
            "enable_streaming": bool(self.config.get("stream", False)),
        }
        if session_id:
            upstream_body["session_id"] = str(session_id)[:64]

        reply, raw = self._call_astrbot(upstream_body)
        if reply is None:
            self._json(502, {"error": raw or "AstrBot 没有返回内容"})
            return
        if not reply.strip():
            # 只剩下思考内容被切干净了，说明这轮模型没给出正文
            self._json(502, {"error": "实乃里好像走神了，再说一次试试？"})
            return

        self._json(200, {"reply": reply, "session_id": upstream_body.get("session_id", "")})

    # ---------- 调 AstrBot ----------
    def _call_astrbot(self, body: dict):
        cfg = self.config
        url = cfg["astrbot_base"] + "/api/v1/chat"
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=data,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "Accept": "text/event-stream, application/json",
                "Authorization": "Bearer " + cfg["api_key"],
            },
        )

        try:
            with urllib.request.urlopen(req, timeout=cfg["timeout"]) as resp:
                ctype = (resp.headers.get("Content-Type") or "").lower()
                if "text/event-stream" in ctype:
                    return self._read_sse(resp)
                raw = resp.read().decode("utf-8", "replace")
                if self.debug:
                    print("[debug] 上游返回:", raw[:2000], flush=True)
                try:
                    return strip_thinking(extract_text(json.loads(raw)) or ""), raw
                except json.JSONDecodeError:
                    return raw, raw
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", "replace")[:300]
            # 关了流式却报错，说明这版 AstrBot 不认这个参数，退回流式重试一次
            if exc.code >= 400 and body.get("enable_streaming") is False:
                body["enable_streaming"] = True
                return self._call_astrbot(body)
            if exc.code == 401:
                return None, "API Key 无效或已过期（401）"
            if exc.code == 403:
                return None, "API Key 缺少 chat 权限（403）"
            return None, f"AstrBot 返回 {exc.code}：{detail}"
        except urllib.error.URLError as exc:
            return None, f"连不上 AstrBot：{exc.reason}"
        except Exception as exc:  # noqa: BLE001
            return None, f"调用出错：{exc}"

    def _read_sse(self, resp):
        """把 SSE 流合并成一段文本。"""
        chunks: list[str] = []
        raws: list[str] = []
        for raw_line in resp:
            line = raw_line.decode("utf-8", "replace").strip()
            if not line:
                continue
            raws.append(line)
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data in ("", "[DONE]", "null"):
                continue
            try:
                obj = json.loads(data)
            except json.JSONDecodeError:
                chunks.append(data)
                continue
            # 思考过程整帧丢弃，不要混进正文
            if is_reasoning(obj):
                continue
            # 结束标记直接跳过
            if isinstance(obj, dict) and obj.get("type") in (
                "end",
                "done",
                "finish",
                "complete",
            ) and not extract_text(obj):
                continue
            text = extract_text(obj)
            if text:
                chunks.append(text)

        if self.debug:
            print("[debug] SSE 帧数:", len(chunks), flush=True)
            print("[debug] SSE 原始行:", "\n".join(raws[:40]), flush=True)

        reply = strip_thinking(merge_chunks(chunks).strip())
        if not reply:
            return None, "AstrBot 流式返回里没有可识别的文本"
        return reply, ""


def main():
    parser = argparse.ArgumentParser(description="花花Bot 聊天代理")
    parser.add_argument("--config", default=str(HERE / "config.json"))
    parser.add_argument("--debug", action="store_true", help="打印 AstrBot 的原始返回")
    parser.add_argument("--port", type=int, help="临时覆盖监听端口，例如 --port 8081")
    parser.add_argument("--base", help="临时覆盖 AstrBot 地址，例如 --base http://127.0.0.1:6185")
    args = parser.parse_args()

    cfg = load_config(Path(args.config))
    if args.port:
        cfg["listen_port"] = args.port
    if args.base:
        cfg["astrbot_base"] = args.base.rstrip("/")
    Handler.config = cfg
    Handler.debug = args.debug
    Handler.limiter = RateLimiter(
        int(cfg["rate_limit"]["window_seconds"]), int(cfg["rate_limit"]["max_requests"])
    )

    print("=" * 46, flush=True)
    print(" 花花Bot 聊天代理", flush=True)
    print(f" 监听：http://{cfg['listen_host']}:{cfg['listen_port']}", flush=True)
    print(f" 上游：{cfg['astrbot_base']}/api/v1/chat", flush=True)
    print(f" API Key：{'已配置' if cfg['api_key'] else '❌ 未配置（请在 config.json 里填写）'}", flush=True)
    print("=" * 46, flush=True)

    try:
        httpd = ThreadingHTTPServer((cfg["listen_host"], cfg["listen_port"]), Handler)
    except OSError as exc:
        winerr = getattr(exc, "winerror", None)
        print("", flush=True)
        print("× 启动失败：端口 %s 已被其他程序占用" % cfg["listen_port"], flush=True)
        if winerr in (10048, 10013) or getattr(exc, "errno", None) in (98, 13):
            print("  常见原因：AstrBot 的 WebUI 就跑在这个端口上。", flush=True)
            print("  解决办法（任选其一）：", flush=True)
            print("    1) 换一个端口：python chat_proxy.py --port 8081", flush=True)
            print("       然后同步修改 config.json 的 listen_port 和 IIS 规则里的端口", flush=True)
            print("    2) 停掉占用该端口的程序（不推荐，可能影响 AstrBot）", flush=True)
            print("", flush=True)
            print("  查看是谁占用的：", flush=True)
            print("    Get-NetTCPConnection -LocalPort %s -State Listen |" % cfg["listen_port"], flush=True)
            print("      Select-Object OwningProcess |", flush=True)
            print("      Get-Process -Id {$_.OwningProcess}", flush=True)
        raise SystemExit(1)

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止", flush=True)
        httpd.shutdown()


if __name__ == "__main__":
    main()
