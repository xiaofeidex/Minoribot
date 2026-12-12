#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从游戏官方谱面文件（easy.sus，单首仅 ~1.5 KB）提取每首歌的真实 BPM，写入 ktv-index.json。

用法：
    python docs/ktv-kit/scripts/fetch_bpm.py --site huahua-handover-20261204
"""
import argparse
import concurrent.futures
import gzip
import json
import os
import re
import time
import urllib.request

ASSETS = "https://assets-esa.unipjsk.com/startapp/music/music_score/%04d_01/%s"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
BPM_RE = re.compile(r"^#BPM[0-9A-Za-z]+:\s*([0-9]+(?:\.[0-9]+)?)", re.M)


def fetch_bpm_one(mid):
    for diff in ("easy", "normal", "expert"):
        url = ASSETS % (mid, diff)
        for attempt in range(3):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "gzip"})
                with urllib.request.urlopen(req, timeout=20) as r:
                    raw = r.read()
                    if (r.headers.get("Content-Encoding") or "").lower() == "gzip" or raw[:2] == b"\x1f\x8b":
                        raw = gzip.decompress(raw)
                txt = raw.decode("utf-8", errors="ignore")
                ms = BPM_RE.findall(txt)
                if ms:
                    val = float(ms[0])
                    if 30.0 <= val <= 400.0:
                        return mid, round(val, 2) if val % 1 else int(val)
                break
            except Exception:
                time.sleep(0.4 * (attempt + 1))
    return mid, None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default="huahua-handover-20261204")
    ap.add_argument("--workers", type=int, default=8)
    args = ap.parse_args()

    idx_path = os.path.join(args.site, "assets", "data", "ktv-index.json")
    with open(idx_path, encoding="utf-8") as f:
        index = json.load(f)

    songs = index.get("songs") or []
    print(f"拉取 {len(songs)} 首官方谱面 BPM（{args.workers} 线程）…", flush=True)
    t0 = time.time()
    bpm_map = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = [pool.submit(fetch_bpm_one, s["id"]) for s in songs]
        for fut in concurrent.futures.as_completed(futs):
            mid, bpm = fut.result()
            if bpm is not None:
                bpm_map[mid] = bpm

    ok = 0
    for s in songs:
        if s["id"] in bpm_map:
            s["bpm"] = bpm_map[s["id"]]
            ok += 1

    with open(idx_path, "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, separators=(",", ":"))
    print(f"完成！成功写入 {ok}/{len(songs)} 首官方 BPM，耗时 {time.time() - t0:.1f}s。", flush=True)


if __name__ == "__main__":
    main()
