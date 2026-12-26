"""小游戏成绩服务（纯标准库）。

启动：
    python score_api.py --port 8084

接口：
    GET  /api/scores?game=flap&limit=10
         → {"scores": [{"name": "...", "score": 23, "at": 1700000000}]}
    POST /api/scores  {"game": "flap", "name": "实乃里", "score": 23}
         → {"ok": true, "rank": 3, "scores": [...]}

    猜推角（oshi.html）的「大家学到的答案」：
    GET  /api/oshi/learn
         → {"ok": true, "c": {"10": {"f_eat": {"0": 3}}}, "cells": 1, "answers": 3}
    POST /api/oshi/learn  {"paths": ["c/10/f_eat/0", ...]}
         → {"ok": true, "added": 3, "cells": ..., "answers": ...}
        只接受「角色编号 / 题目 id / 选项编号」的 +1，拒收其它字段；不记录 IP。

分数存在脚本同目录的 scores.json，最多保留每个游戏的前 100 名；
猜推角的计数存在 oshi_learn.json（只有计数，没有个人信息）。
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

# ---- 猜推角：大家学到的答案（计数） ----
OSHI_STORE = os.path.join(HERE, "oshi_learn.json")
OSHI_CHARS = 56
OSHI_MAX_PER_REQ = 40          # 一局最多 30 题，留点余量
OSHI_CELL_CAP = 200000         # 单个计数格子的上限，防刷
OSHI_RATE_WINDOW = 60          # 每个 IP 的限流窗口（秒）
OSHI_RATE_MAX = 8              # 窗口内最多提交次数
OSHI_QIDS = {
    "loud", "sport", "craft", "spot", "kind", "tennen", "effort",
    "f_eat", "f_island", "f_ghost", "f_late", "f_prank", "f_class", "f_fight",
    "f_cry", "f_spend", "f_liar", "f_mess", "f_villain", "f_hero", "f_blush",
    "f_solo", "f_sore", "f_hw", "f_after", "f_nap", "f_exam", "f_tsukkomi",
    "f_tsun", "f_hot", "f_adult", "f_mystery", "f_stream", "f_otaku",
    "f_regret", "f_lead", "f_trend", "f_cool", "f_sweet", "f_frill",
    "f_dark", "f_wafuku", "f_prince", "f_princess", "f_museum", "f_machine",
    "f_alone", "f_serious", "f_gap", "f_cat", "f_dog", "f_care", "f_friend",
    "f_surprise", "f_karaoke", "f_santa", "f_coaster", "f_snow", "f_invis",
    "f_qangry", "f_praise", "f_blurt", "f_deadpan", "f_plan", "f_pet",
    "f_arcade", "f_zombie", "f_tameguchi", "f_worry", "f_pushover",
    "f_indecisive", "f_idolfan", "f_fancy", "f_stagefright", "f_blunt",
    "f_tongue", "f_lonely", "f_temper", "f_curt", "f_notice", "f_advice",
    "f_allround", "f_picky", "f_swing", "f_swung", "f_insecure", "f_cute",
}
_OSHI_HITS = {}                # ip -> [时间戳, ...]，只存在内存里


def load_oshi():
    """读计数表 {"c": {"<角色>": {"<题目>": {"<选项>": 次数}}}}。"""
    if not os.path.exists(OSHI_STORE):
        return {"c": {}}
    try:
        with open(OSHI_STORE, "r", encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict) and isinstance(data.get("c"), dict):
            return {"c": data["c"]}
    except (OSError, json.JSONDecodeError):
        pass
    return {"c": {}}


def save_oshi(data):
    tmp = OSHI_STORE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, OSHI_STORE)


def oshi_totals(data):
    cells = 0
    answers = 0
    for by_q in data.get("c", {}).values():
        for by_a in by_q.values():
            for n in by_a.values():
                cells += 1
                answers += n
    return cells, answers


def clean_oshi_paths(raw):
    """把 ["c/10/f_eat/0", ...] 校验成 (c, qid, a) 三元组；不合法的丢掉。"""
    out = []
    seen = set()
    if not isinstance(raw, list):
        return out
    for item in raw[:OSHI_MAX_PER_REQ]:
        if not isinstance(item, str):
            continue
        parts = item.strip().split("/")
        if len(parts) != 4 or parts[0] != "c":
            continue
        try:
            c = int(parts[1])
            a = int(parts[3])
        except ValueError:
            continue
        qid = parts[2]
        if not (0 <= c < OSHI_CHARS) or not (0 <= a < 5) or qid not in OSHI_QIDS:
            continue
        key = (c, qid, a)
        if key in seen:
            continue
        seen.add(key)
        out.append(key)
    return out


def oshi_rate_ok(ip, now):
    """每个 IP 每分钟最多 OSHI_RATE_MAX 次提交；只做内存限流，不落盘。"""
    hits = [t for t in _OSHI_HITS.get(ip, []) if now - t < OSHI_RATE_WINDOW]
    if len(hits) >= OSHI_RATE_MAX:
        _OSHI_HITS[ip] = hits
        return False
    hits.append(now)
    _OSHI_HITS[ip] = hits
    return True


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
        path = parsed.path.rstrip("/")
        if path == "/api/oshi/learn":
            with LOCK:
                data = load_oshi()
            cells, answers = oshi_totals(data)
            self._json(200, {"ok": True, "c": data["c"], "cells": cells, "answers": answers})
            return
        if path != "/api/scores":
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

    def _oshi_learn(self, payload):
        """收一局「猜推角」的答案计数：只加 +1，不存 IP，不存其它字段。"""
        if not isinstance(payload, dict):
            self._json(400, {"error": "请求格式不对"})
            return
        paths = clean_oshi_paths(payload.get("paths"))
        if not paths:
            self._json(400, {"error": "没有可记录的答案"})
            return
        ip = self.client_address[0] if self.client_address else ""
        now = int(time.time())
        if not oshi_rate_ok(ip, now):
            self._json(429, {"error": "提交太频繁，请稍后再试"})
            return
        with LOCK:
            data = load_oshi()
            by_c = data["c"]
            for c, qid, a in paths:
                by_q = by_c.setdefault(str(c), {})
                by_a = by_q.setdefault(qid, {})
                ak = str(a)
                by_a[ak] = min(OSHI_CELL_CAP, int(by_a.get(ak, 0)) + 1)
            save_oshi(data)
            cells, answers = oshi_totals(data)
        self._json(200, {"ok": True, "added": len(paths), "cells": cells, "answers": answers})

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        if path not in ("/api/scores", "/api/oshi/learn"):
            self._json(404, {"error": "not found"})
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
            payload = json.loads(self.rfile.read(length) or b"{}")
        except (ValueError, json.JSONDecodeError):
            self._json(400, {"error": "请求格式不对"})
            return

        if path == "/api/oshi/learn":
            self._oshi_learn(payload)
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
    print(f" 猜推角计数：{OSHI_STORE}", flush=True)
    print("=" * 46, flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止", flush=True)
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
