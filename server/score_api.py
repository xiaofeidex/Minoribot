"""小游戏成绩服务（纯标准库）。

启动：
    python score_api.py --port 8084

接口：
    GET  /api/scores?game=flap&limit=10
         → {"scores": [{"name": "...", "score": 23, "at": 1700000000}]}
    POST /api/scores  {"game": "flap", "name": "实乃里", "score": 23}
         → {"ok": true, "rank": 3, "scores": [...]}

分数存在脚本同目录的 scores.json，最多保留每个游戏的前 100 名。
"""

import argparse
import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
STORE = os.path.join(HERE, "scores.json")
LOCK = threading.Lock()

KEEP_TOP = 100
MAX_NAME = 12
GAMES = {"flap", "doudizhu", "gomoku"}
MAX_SCORE = {"flap": 9999, "doudizhu": 9999, "gomoku": 999}


def load_all():
    if not os.path.exists(STORE):
        return {}
    try:
        with open(STORE, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            return {}
        # 老数据里可能有同名重复项，读的时候统一去重
        return {game: dedupe(rows) for game, rows in data.items()}
    except (OSError, json.JSONDecodeError):
        return {}


def save_all(data):
    tmp = STORE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    os.replace(tmp, STORE)


def dedupe(rows):
    """同一个名字只留最高分那条（忽略大小写）。"""
    best = {}
    for r in rows:
        key = str(r.get("name", "")).casefold()
        cur = best.get(key)
        if cur is None or r.get("score", 0) > cur.get("score", 0):
            best[key] = r
        elif r.get("score", 0) == cur.get("score", 0) and not cur.get("ip") and r.get("ip"):
            # 同分时优先保留带 IP 的那条（说明是新数据）
            best[key] = r
    return sorted(best.values(), key=lambda r: (-r.get("score", 0), r.get("at", 0)))


def upsert(rows, name, score, ip, now):
    """写入一条成绩。

    返回 (rows, status)：
      "ok"       写入/刷新成功
      "occupied" 这个名字已经被别人（其它 IP）占用
      "kept"     同一个人，但这次分数没有更高
    """
    name_key = name.casefold()
    same_name = next((r for r in rows if str(r.get("name", "")).casefold() == name_key), None)

    if same_name is not None:
        owner_ip = same_name.get("ip", "")
        if owner_ip and owner_ip != ip:
            return rows, "occupied"
        if not owner_ip:
            # 老数据没有 IP 记录：这次上传即认领，并补上 IP
            same_name["ip"] = ip

    if same_name is None:
        rows = rows + [{"name": name, "score": score, "at": now, "ip": ip}]
        return dedupe(rows), "ok"

    if score > same_name.get("score", 0):
        rows = [r for r in rows if r is not same_name]
        rows.append({"name": name, "score": score, "at": now, "ip": ip})
        return dedupe(rows), "ok"

    return rows, "kept"


def public_rows(rows):
    """对外的排行榜不带 ip。"""
    return [{"name": r.get("name"), "score": r.get("score"), "at": r.get("at")} for r in rows]


def top_scores(data, game, limit=10):
    rows = data.get(game, [])
    rows = sorted(rows, key=lambda r: (-r.get("score", 0), r.get("at", 0)))
    return rows[:limit]


def clean_name(raw):
    name = "".join(ch for ch in str(raw or "").strip() if ch.isprintable())
    name = name.replace("\n", " ").replace("\r", " ")
    return name[:MAX_NAME] or "匿名"


class Handler(BaseHTTPRequestHandler):
    server_version = "HuahuaScore/1.0"

    def log_message(self, *args):
        pass

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path.rstrip("/") != "/api/scores":
            self._json(404, {"error": "not found"})
            return
        qs = parse_qs(parsed.query)
        game = (qs.get("game") or ["flap"])[0]
        if game not in GAMES:
            self._json(400, {"error": "未知游戏"})
            return
        try:
            limit = max(1, min(50, int((qs.get("limit") or ["10"])[0])))
        except ValueError:
            limit = 10
        with LOCK:
            data = load_all()
        self._json(200, {"scores": public_rows(top_scores(data, game, limit))})

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path.rstrip("/") != "/api/scores":
            self._json(404, {"error": "not found"})
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
            payload = json.loads(self.rfile.read(length) or b"{}")
        except (ValueError, json.JSONDecodeError):
            self._json(400, {"error": "请求格式不对"})
            return

        game = str(payload.get("game") or "flap")
        if game not in GAMES:
            self._json(400, {"error": "未知游戏"})
            return

        try:
            score = int(payload.get("score"))
        except (TypeError, ValueError):
            self._json(400, {"error": "分数必须是数字"})
            return
        if score < 0 or score > MAX_SCORE.get(game, 9999):
            self._json(400, {"error": "分数超出范围"})
            return

        name = clean_name(payload.get("name"))
        ip = self.client_address[0] if self.client_address else ""

        with LOCK:
            data = load_all()
            rows = data.setdefault(game, [])

            rows, status = upsert(rows, name, score, ip, int(time.time()))
            if status == "occupied":
                self._json(409, {"error": "名称已被占用，换一个吧"})
                return

            if status == "ok":
                data[game] = rows[:KEEP_TOP]
                save_all(data)

            board = top_scores(data, game, 10)
            rank = next((i + 1 for i, r in enumerate(board) if str(r.get("name", "")).casefold() == name.casefold()), None)
            best = next((r.get("score") for r in board if str(r.get("name", "")).casefold() == name.casefold()), score)

        self._json(
            200,
            {
                "ok": True,
                "improved": status == "ok",
                "best": best,
                "rank": rank,
                "scores": public_rows(board),
            },
        )


def main():
    ap = argparse.ArgumentParser(description="小游戏成绩服务")
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8084)
    args = ap.parse_args()

    srv = ThreadingHTTPServer((args.host, args.port), Handler)
    print("=" * 46, flush=True)
    print(" 花花Bot · 小游戏成绩服务", flush=True)
    print(f" 监听：http://{args.host}:{args.port}", flush=True)
    print(f" 存档：{STORE}", flush=True)
    print("=" * 46, flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止", flush=True)
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
