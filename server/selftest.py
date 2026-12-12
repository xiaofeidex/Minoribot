#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
聊天代理自测脚本（不需要真实的 AstrBot）
------------------------------------------------
在本机起一个「假的 AstrBot」模拟 /api/v1/chat，再启动 chat_proxy.py 打真实请求，验证：

  1. 健康检查
  2. SSE 流式返回能拼成整段文字
  3. 普通 JSON 返回也能识别
  4. 跨域预检与来源白名单
  5. 超长 / 空消息被拒绝
  6. 限流生效
  7. API Key 错误时给出友好提示

用法：python server/selftest.py
"""

import json
import os
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

HERE = Path(__file__).resolve().parent
ALLOW_ORIGIN = "http://minoribot-qiz.art"


def free_port() -> int:
    """向系统要一个空闲端口，避免和残留进程冲突。"""
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


UPSTREAM_PORT = free_port()
PROXY_PORT = free_port()
MODE = {"value": "sse"}
PASS, FAIL = [], []


def check(name, ok, extra=""):
    (PASS if ok else FAIL).append(name)
    print(f"  {'[OK]' if ok else '[!!]'} {name}  {extra}", flush=True)


class FakeAstrBot(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):  # noqa: N802
        length = int(self.headers.get("Content-Length") or 0)
        json.loads(self.rfile.read(length) or b"{}")

        if self.headers.get("Authorization") != "Bearer abk_test_key":
            self.send_response(401)
            self.end_headers()
            self.wfile.write(b'{"detail":"bad key"}')
            return

        if MODE["value"] == "sse":
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            for piece in ["ふふっ、", "今天也要", "一起加油哦～"]:
                payload = json.dumps({"type": "text", "data": piece}, ensure_ascii=False)
                self.wfile.write(f"data: {payload}\n\n".encode())
                self.wfile.flush()
                time.sleep(0.05)
            self.wfile.write(b"data: [DONE]\n\n")
            self.wfile.flush()
        elif MODE["value"] == "cumulative":
            # 累积式：每帧都是「到目前为止的全文」
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.end_headers()
            full = ""
            for piece in ["ふふっ、", "今天也要", "一起加油哦～"]:
                full += piece
                payload = json.dumps({"type": "text", "data": full}, ensure_ascii=False)
                self.wfile.write(f"data: {payload}\n\n".encode())
                self.wfile.flush()
                time.sleep(0.03)
            self.wfile.write(b"data: [DONE]\n\n")
            self.wfile.flush()
        else:
            raw = json.dumps(
                {"reply": "今天也一起加油哦～", "session_id": "abc"}, ensure_ascii=False
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)


def http(method, url, data=None, timeout=20, headers=None):
    req = urllib.request.Request(url, method=method)
    if data is not None:
        req.data = json.dumps(data, ensure_ascii=False).encode()
        req.add_header("Content-Type", "application/json")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode(), dict(r.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(), dict(e.headers)


def start_proxy(env, config_path):
    proc = subprocess.Popen(
        [sys.executable, str(HERE / "chat_proxy.py"), "--config", str(config_path)],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    base = f"http://127.0.0.1:{env['PROXY_PORT']}"
    for _ in range(80):
        try:
            if http("GET", base + "/api/health", timeout=2)[0] == 200:
                return proc
        except Exception:
            pass
        if proc.poll() is not None:
            print("  代理启动失败，输出：")
            print(proc.stdout.read())
            raise SystemExit(1)
        time.sleep(0.2)
    raise SystemExit("代理没有在预期时间内启动")


def main():
    upstream = ThreadingHTTPServer(("127.0.0.1", UPSTREAM_PORT), FakeAstrBot)
    threading.Thread(target=upstream.serve_forever, daemon=True).start()

    # 临时配置：把跨域白名单也放进去，让所有测试复用同一个代理实例
    cfg_path = HERE / "_tmp_selftest.json"
    cfg_path.write_text(
        json.dumps(
            {
                "astrbot_base": f"http://127.0.0.1:{UPSTREAM_PORT}",
                "listen_host": "127.0.0.1",
                "listen_port": PROXY_PORT,
                "allowed_origins": [ALLOW_ORIGIN],
                "rate_limit": {"window_seconds": 300, "max_requests": 20},
                "max_message_chars": 500,
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    env = dict(os.environ)
    env.update({"ASTRBOT_API_KEY": "abk_test_key", "PROXY_PORT": str(PROXY_PORT)})
    base = f"http://127.0.0.1:{PROXY_PORT}"
    proxy = start_proxy(env, cfg_path)

    try:
        print("\n[1] 健康检查")
        code, body, _ = http("GET", base + "/api/health")
        data = json.loads(body)
        check("返回 200", code == 200, body[:80])
        check("报告 API Key 已配置", data.get("key_configured") is True)

        print("\n[2] SSE 流式拼装")
        code, body, _ = http(
            "POST",
            base + "/api/chat",
            {"message": "早上好", "username": "tester", "session_id": "s1"},
        )
        data = json.loads(body) if code == 200 else {}
        check("返回 200", code == 200, body[:80])
        check("文本拼接正确", data.get("reply") == "ふふっ、今天也要一起加油哦～", data.get("reply", ""))

        print("\n[2b] 累积式流（每帧带全文，不能重复拼接）")
        MODE["value"] = "cumulative"
        code, body, _ = http("POST", base + "/api/chat", {"message": "再试一次", "username": "tester"})
        data = json.loads(body) if code == 200 else {}
        check("返回 200", code == 200, body[:80])
        check(
            "没有重复拼接",
            data.get("reply") == "ふふっ、今天也要一起加油哦～",
            data.get("reply", ""),
        )
        MODE["value"] = "sse"

        print("\n[3] 普通 JSON 返回")
        MODE["value"] = "json"
        code, body, _ = http("POST", base + "/api/chat", {"message": "在吗"})
        data = json.loads(body) if code == 200 else {}
        check("返回 200", code == 200, body[:80])
        check("识别 reply 字段", data.get("reply") == "今天也一起加油哦～", data.get("reply", ""))
        MODE["value"] = "sse"

        print("\n[4] 跨域预检与来源白名单")
        code, _, headers = http("OPTIONS", base + "/api/chat", headers={"Origin": ALLOW_ORIGIN})
        allow = headers.get("Access-Control-Allow-Origin")
        allow_headers = headers.get("Access-Control-Allow-Headers") or ""
        check("预检返回 204", code == 204, str(code))
        check("放行正确来源", allow == ALLOW_ORIGIN, str(allow))
        check("允许 Content-Type 头", "Content-Type" in allow_headers, allow_headers)

        code, body, headers = http(
            "POST",
            base + "/api/chat",
            {"message": "hi", "username": "u1"},
            headers={"Origin": ALLOW_ORIGIN},
        )
        data = json.loads(body) if code == 200 else {}
        check("POST 带跨域头", headers.get("Access-Control-Allow-Origin") == ALLOW_ORIGIN)
        check(
            "跨域请求能拿到回复",
            data.get("reply") == "ふふっ、今天也要一起加油哦～",
            data.get("reply", ""),
        )

        code, _, headers = http(
            "OPTIONS", base + "/api/chat", headers={"Origin": "http://evil.example.com"}
        )
        check(
            "拒绝陌生来源",
            headers.get("Access-Control-Allow-Origin") is None,
            str(headers.get("Access-Control-Allow-Origin")),
        )

        print("\n[5] 非法输入")
        code, body, _ = http("POST", base + "/api/chat", {"message": "啊" * 600})
        check("超长消息返回 400", code == 400, body[:60])
        code, body, _ = http("POST", base + "/api/chat", {"message": "   "})
        check("空消息返回 400", code == 400, body[:60])
        code, body, _ = http("POST", base + "/api/chat", {"hello": "world"})
        check("缺少 message 返回 400", code == 400, body[:60])

        print("\n[6] 限流")
        codes = [
            http("POST", base + "/api/chat", {"message": "hi", "username": "spam"})[0]
            for _ in range(26)
        ]
        check("出现 429", 429 in codes, f"26 次里 429 有 {codes.count(429)} 次")

        proxy.terminate()
        proxy.wait(timeout=5)

        print("\n[7] API Key 错误时的提示")
        env["ASTRBOT_API_KEY"] = "abk_wrong"
        proxy = start_proxy(env, cfg_path)
        code, body, _ = http("POST", base + "/api/chat", {"message": "hi", "username": "u2"})
        check("返回 502", code == 502, body[:80])
        check("提示与 Key 有关", "Key" in body or "401" in body, body[:80])

    finally:
        proxy.terminate()
        upstream.shutdown()
        cfg_path.unlink(missing_ok=True)

    print("\n" + "=" * 46)
    print(f" 通过 {len(PASS)} 项，失败 {len(FAIL)} 项")
    if FAIL:
        print(" 失败项: " + ", ".join(FAIL))
    print("=" * 46)
    return 0 if not FAIL else 1


if __name__ == "__main__":
    sys.exit(main())
