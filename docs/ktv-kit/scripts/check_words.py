#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""逐字时间轴 words[] 全库体检。

检查每首歌的 lines[].words[] 是否和歌词行「对得上」：

  1) 结构：from/to 是整数、在 text 范围内、按序且不重叠；start/end 是数字、start < end、按序。
  2) 覆盖：行里所有非空白字符是否都被 words 覆盖（没被覆盖的字不会逐字扫色）。
  3) 对齐：首字 start 与行 start 的偏差 —— 与前端 ktv.js `hasExactWordTiming()` 同一条门槛
     （|words[0].start - line.start| <= 1.2s）；超出的行会退回「句内均匀推进」。
     另外统计字轴越出本行（起/止）和越到上一行的情况。
  4) 缺词行：没有 words[] 的行（前端按整句线性扫色）。

用法：
    python check_words.py --site C:\\huahua
    python check_words.py --site C:\\huahua --verbose      # 列出问题行
    python check_words.py --site C:\\huahua --json out.json

退出码：0 = 没有硬错；1 = 有硬错（结构 / 时间不是数字 / 索引越界 / 时间倒序）。
"""

import argparse
import json
import os
import unicodedata
from collections import Counter, defaultdict


def is_sung_char(ch):
    """会被逐字扫色的字符：除空白、标点、符号以外的字。"""
    if ch.isspace():
        return False
    if ch in "～〜…":
        return False
    return not unicodedata.category(ch).startswith(("P", "S"))

EXACT_TOL = 1.2        # 与 ktv.js hasExactWordTiming 一致
START_EARLY = 0.3      # words 起点早于行起点多少秒算越界
END_LATE = 0.5         # words 终点晚于行终点多少秒算越界
OVERLAP_TOL = 0.3      # 字轴起点早于上一行结束时，多少秒内不算越界


def read_json(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def is_num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def audit_line(line):
    """返回 (kind, detail)；kind: ok / hard / warn...。"""
    words = line.get("words")
    if not words:
        return "no_words", None
    text = line.get("text") or ""
    prev_to = -1
    prev_start = None
    zero_len = 0
    decreasing = False
    covered = [False] * len(text)
    for k, w in enumerate(words):
        fr, to = w.get("from"), w.get("to")
        s, e = w.get("start"), w.get("end")
        if not (isinstance(fr, int) and isinstance(to, int)):
            return "hard", "word %d: from/to 不是整数" % k
        if not (0 <= fr < to <= len(text)):
            return "hard", "word %d: from/to 越界 (%s,%s) len=%d" % (k, fr, to, len(text))
        if fr < prev_to:
            return "hard", "word %d: from/to 与上一个词重叠" % k
        if not (is_num(s) and is_num(e)):
            return "hard", "word %d: start/end 不是数字" % k
        if s > e + 1e-9:
            return "hard", "word %d: start > end (%.3f > %.3f)" % (k, s, e)
        if s >= e:
            zero_len += 1
        if prev_start is not None and s < prev_start - 0.001:
            decreasing = True
        prev_start = s
        prev_to = to
        for c in range(fr, to):
            covered[c] = True
    # 真正会被扫色的字（标点/符号不算）是否都被覆盖
    uncovered = sum(1 for c, ch in enumerate(text) if not covered[c] and is_sung_char(ch))
    return "words", {
        "zero_len": zero_len,
        "decreasing": decreasing,
        "uncovered": uncovered,
        "w0": words[0]["start"],
        "wlast_end": words[-1]["end"],
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--site", default=os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))) or r"C:\huahua")
    ap.add_argument("--verbose", action="store_true", help="逐条列出问题行")
    ap.add_argument("--json", default="", help="把体检结果写成 JSON")
    args = ap.parse_args()

    data = os.path.join(args.site, "assets", "data")
    idx = read_json(os.path.join(data, "ktv-index.json"))
    songs = idx["songs"]
    by_id = {s["id"]: s for s in songs}
    ktv_dir = os.path.join(data, "ktv")
    files = {}
    for fn in os.listdir(ktv_dir):
        if fn.endswith(".json") and fn[:-5].isdigit():
            files[int(fn[:-5])] = os.path.join(ktv_dir, fn)

    lyric_ids = sorted(mid for mid, s in by_id.items() if not s.get("noLyrics") and mid in files)
    missing_files = sorted(mid for mid, s in by_id.items() if not s.get("noLyrics") and mid not in files)
    extra_files = sorted(mid for mid in files if mid not in by_id)

    print("[1/2] 读取曲库 …")
    print("      索引 %d 首：有歌词 %d 首，纯音乐 %d 首" % (len(songs), len(lyric_ids), sum(1 for s in songs if s.get("noLyrics"))))
    if missing_files:
        print("      ✗ 索引里标了有词却没有歌词文件：%s" % missing_files)
    if extra_files:
        print("      · 有文件但不在索引（限时下架保留）：%s" % extra_files)

    st = Counter()
    ex = defaultdict(list)
    songs_no_words = set()
    songs_fail_exact = set()
    line_total = 0
    word_total = 0

    for mid in lyric_ids:
        d = read_json(files[mid])
        lines = d.get("lines") or []
        line_total += len(lines)
        for i, line in enumerate(lines):
            kind, info = audit_line(line)
            if kind == "no_words":
                st["no_words"] += 1
                songs_no_words.add(mid)
                ex["no_words"].append((mid, i))
                continue
            if kind == "hard":
                st["hard"] += 1
                ex["hard"].append((mid, i, info))
                continue
            # kind == "words"
            word_total += 1
            st["words"] += 1
            if info["zero_len"]:
                st["zero_len_lines"] += 1
                ex["zero_len_lines"].append((mid, i, info["zero_len"]))
            if info["decreasing"]:
                st["decreasing_lines"] += 1
                ex["decreasing_lines"].append((mid, i))
            if info["uncovered"]:
                st["uncovered_lines"] += 1
                ex["uncovered_lines"].append((mid, i, info["uncovered"]))
            ds = info["w0"] - line["start"]
            de = info["wlast_end"] - line["end"]
            if abs(ds) > EXACT_TOL:
                st["fail_exact"] += 1
                songs_fail_exact.add(mid)
                ex["fail_exact"].append((mid, i, round(ds, 2)))
            if ds < -START_EARLY:
                st["start_before_line"] += 1
                ex["start_before_line"].append((mid, i, round(ds, 2)))
            if de > END_LATE:
                st["end_after_line"] += 1
                ex["end_after_line"].append((mid, i, round(de, 2)))
            if info["w0"] > line["end"]:
                st["start_after_line_end"] += 1
                ex["start_after_line_end"].append((mid, i, round(info["w0"] - line["end"], 2)))
            if i > 0:
                prev = lines[i - 1]
                pw = prev.get("words")
                if pw and info["w0"] < prev["end"] - OVERLAP_TOL:
                    st["overlap_prev"] += 1

    print("[2/2] 逐字轴体检 …")
    print("      行 %d ｜ 有 words %d（%.1f%%）｜ 缺 words %d（%d 首）"
          % (line_total, word_total, word_total * 100.0 / max(1, line_total), st["no_words"], len(songs_no_words)))
    print("      结构/时间硬错：%d" % st["hard"])
    print("      ⚠ 首字与行起点偏差 >%.1fs（前端会退回句内线性扫色）：%d 行 / %d 首"
          % (EXACT_TOL, st["fail_exact"], len(songs_fail_exact)))
    print("      ⚠ 首字早于句首 %.1fs 以上：%d 行" % (START_EARLY, st["start_before_line"]))
    print("      ⚠ 末字晚于句末 %.1fs 以上：%d 行" % (END_LATE, st["end_after_line"]))
    print("      ⚠ 首字落在句末之后：%d 行" % st["start_after_line_end"])
    print("      ⚠ 字轴起点早于上一行结束 %.1fs 以上：%d 行" % (OVERLAP_TOL, st["overlap_prev"]))
    print("      ⚠ 时间倒退：%d 行 ｜ start==end 的零时长字：%d 行" % (st["decreasing_lines"], st["zero_len_lines"]))
    print("      · 有演唱字没被 words 覆盖的行（标点/符号不算）：%d 行" % st["uncovered_lines"])

    if args.verbose:
        for k in ("hard", "fail_exact", "start_after_line_end", "start_before_line", "decreasing_lines"):
            if ex[k]:
                print("\n== %s (%d) ==" % (k, len(ex[k])))
                for row in ex[k][:60]:
                    print("   ", row)

    if args.json:
        out = {
            "index": {"version": idx.get("version"), "count": idx["count"]},
            "lyricSongs": len(lyric_ids), "noLyrics": sum(1 for s in songs if s.get("noLyrics")),
            "lines": line_total, "wordLines": word_total,
            "missingWordLines": st["no_words"], "songsWithMissingWordLines": len(songs_no_words),
            "hardErrors": st["hard"],
            "warnings": {k: st[k] for k in ("fail_exact", "start_before_line", "end_after_line",
                                            "start_after_line_end", "overlap_prev", "decreasing_lines",
                                            "zero_len_lines", "uncovered_lines")},
            "songsFailExact": sorted(songs_fail_exact),
            "songsNoWords": sorted(songs_no_words),
            "details": {k: v for k, v in ex.items() if k != "no_words"},
        }
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, indent=1)
        print("      → 结果已写入 %s" % args.json)

    if missing_files or st["hard"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
