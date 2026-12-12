#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从 jp-master 回填逐字时间戳 words[]，并修复被 game.lrc:line 平均切坏的曲目（如 550 shake it!）

说明：
- fetch_sekai_lyrics.py 覆盖世界版分词时曾丢掉原文件的 words[] 字段；
- 本脚本只补充每行的 words[]（绝不改动已有的 performers/segments/ruby/translation）；
- 对 timingSource == "game.lrc:line" 且上游原时间轴无碰撞（无 <0.15s 重叠起唱）的曲目
  （例如 550 shake it! 尾部 6 句被压缩成 0.5s/句），恢复上游准确起止时间。

用法：
    python docs/ktv-kit/scripts/backfill_words.py --site huahua-handover-20261204
"""
import argparse
import concurrent.futures
import gzip
import json
import os
import re
import time
import urllib.request

try:
    import brotli
    HAVE_BROTLI = True
except ImportError:
    HAVE_BROTLI = False

MASTER = "https://jp-master.unipjsk.com"
LYRICS = MASTER + "/lyrics"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
PUNCT = re.compile(r"[\s!！?？、。,.・「」『』（）()\[\]【】♪〜~\"'’“”\-—☆↑]")


def norm(s):
    return PUNCT.sub("", s or "").lower()


def jp_get_json(url, tries=4):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "br, gzip"})
            with urllib.request.urlopen(req, timeout=30) as r:
                raw = r.read()
                enc = (r.headers.get("Content-Encoding") or "").lower()
            if enc == "br":
                if not HAVE_BROTLI:
                    raise RuntimeError("brotli module required")
                raw = brotli.decompress(raw)
            elif enc == "gzip":
                raw = gzip.decompress(raw)
            return json.loads(raw.decode("utf-8"))
        except Exception as exc:
            last = exc
            time.sleep(0.5 * (i + 1))
    raise RuntimeError(f"fetch failed {url}: {last}")


def has_duplicate_starts(lines):
    for i in range(len(lines) - 1):
        s0 = lines[i].get("start")
        s1 = lines[i + 1].get("start")
        if isinstance(s0, (int, float)) and isinstance(s1, (int, float)) and abs(s1 - s0) < 0.15:
            return True
    return False


def process_one(mid, h, ktv_dir):
    path = os.path.join(ktv_dir, f"{mid}.json")
    if not os.path.exists(path):
        return ("missing", mid, 0, False)
    with open(path, encoding="utf-8") as f:
        cur = json.load(f)

    cur_lines = cur.get("lines") or []
    already_has_words = any(ln.get("words") for ln in cur_lines)
    is_lrc_line = cur.get("timingSource") == "game.lrc:line"

    if already_has_words and not is_lrc_line:
        return ("skip", mid, 0, False)

    try:
        orig = jp_get_json(f"{LYRICS}/{mid}.{h}.json")
    except Exception:
        return ("err", mid, 0, False)

    orig_lines = orig.get("lines") or []
    if not orig_lines:
        return ("no_orig", mid, 0, False)

    changed = False
    restored_timing = False

    # 1. 修复被 game.lrc:line 平均切坏的曲目（前提：行数一致、文本匹配、上游无重叠时间戳）
    if is_lrc_line and len(cur_lines) == len(orig_lines) and not has_duplicate_starts(orig_lines):
        same_ratio = sum(1 for a, b in zip(cur_lines, orig_lines) if norm(a.get("text")) == norm(b.get("text"))) / max(1, len(cur_lines))
        if same_ratio >= 0.85:
            for a, b in zip(cur_lines, orig_lines):
                if isinstance(b.get("start"), (int, float)):
                    a["start"] = round(b["start"], 3)
                if isinstance(b.get("end"), (int, float)):
                    a["end"] = round(b["end"], 3)
                if b.get("words") and a.get("text") == b.get("text"):
                    a["words"] = b["words"]
            cur["timingSource"] = "jp-master"
            changed = True
            restored_timing = True

    # 2. 回填逐字时间戳 words[]
    words_added = 0
    if not already_has_words:
        # 优先按行号对齐（行数一致），否则按规范化文本顺序匹配
        by_text = {}
        for idx_o, ol in enumerate(orig_lines):
            if ol.get("words"):
                by_text.setdefault(norm(ol.get("text")), []).append((idx_o, ol))
        used_orig = set()
        same_len = len(cur_lines) == len(orig_lines)

        for i, ln in enumerate(cur_lines):
            if ln.get("words"):
                continue
            cand = None
            if same_len and orig_lines[i].get("words") and norm(orig_lines[i].get("text")) == norm(ln.get("text")):
                cand = orig_lines[i]
                used_orig.add(i)
            else:
                for idx_o, ol in by_text.get(norm(ln.get("text")), []):
                    if idx_o not in used_orig:
                        cand = ol
                        used_orig.add(idx_o)
                        break
            if not cand:
                continue
            # 确认文本长度与字符位置兼容，且起唱时间基本对齐（<= 1.2s）
            wlist = cand.get("words") or []
            if not wlist:
                continue
            cur_text = ln.get("text") or ""
            orig_text = cand.get("text") or ""
            w0_start = wlist[0].get("start")
            ln_start = ln.get("start")
            if not isinstance(w0_start, (int, float)) or not isinstance(ln_start, (int, float)):
                continue
            if abs(w0_start - ln_start) > 1.2:
                continue
            if cur_text == orig_text:
                ln["words"] = wlist
                words_added += 1
                changed = True
            elif len(cur_text) == len(orig_text):
                ln["words"] = wlist
                words_added += 1
                changed = True

    if changed:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(cur, f, ensure_ascii=False, separators=(",", ":"))
        return ("updated", mid, words_added, restored_timing)
    return ("none", mid, 0, False)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default="huahua-handover-20261204")
    ap.add_argument("--workers", type=int, default=8)
    args = ap.parse_args()

    ktv_dir = os.path.join(args.site, "assets", "data", "ktv")
    print("[1/2] 拉取 jp-master 歌词索引 …")
    lyr_idx = jp_get_json(LYRICS + "/version.json")["songs"]
    local_ids = sorted(int(f[:-5]) for f in os.listdir(ktv_dir) if f.endswith(".json") and f[:-5].isdigit())
    tasks = [(mid, lyr_idx[str(mid)]) for mid in local_ids if str(mid) in lyr_idx]
    print(f"      本地 {len(local_ids)} 首，匹配上游 {len(tasks)} 首，使用 {args.workers} 线程回填 …")

    updated_songs = 0
    total_word_lines = 0
    restored = []
    skipped = 0
    errors = 0

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = [pool.submit(process_one, mid, h, ktv_dir) for mid, h in tasks]
        for fut in concurrent.futures.as_completed(futs):
            status, mid, w_cnt, r_flag = fut.result()
            if status == "updated":
                updated_songs += 1
                total_word_lines += w_cnt
                if r_flag:
                    restored.append(mid)
            elif status == "skip":
                skipped += 1
            elif status == "err":
                errors += 1

    print(f"[2/2] 完成！更新 {updated_songs} 首（回填 {total_word_lines} 行逐字轴），"
          f"修复 game.lrc:line 时间轴 {len(restored)} 首：{sorted(restored)}，"
          f"原有已含逐字轴跳过 {skipped} 首，失败 {errors} 首。")


if __name__ == "__main__":
    main()
