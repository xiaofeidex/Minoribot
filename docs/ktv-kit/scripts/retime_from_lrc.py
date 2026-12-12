#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""用游戏版 LRC 的时间轴重排歌词行（按字符位置映射）

为什么不用简单的逐行对齐：两边的「断句位置」常常不一样。例如《きゅうくらりん》：

    我们：  大きく育ったもの / 結ばれたつぼみがこんなにも愚かしい
    LRC ：  大きく育ったもの結ばれたつぼみが / こんなにも愚かしい

而游戏又常把两句放在同一行：

    [01:30.718]空っぽが埋まらないこと全部ばれてたらどうしよう

所以这里改成「字符流映射」：把两边的歌词各自拼成一个字符流，
用 LRC 每个时间点在该字符流里的位置，插值出任意字符的时刻。
这样断句不一样也能对上，一行 LRC 覆盖两句时会自动按字数把时间切开。

用法：
    python retime_from_lrc.py --site C:\\huahua --ids 361
    python retime_from_lrc.py --site C:\\huahua            # 全部（对不齐的会跳过）
"""
import argparse
import difflib
import json
import os
import re
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPException
from urllib.error import HTTPError

from build_all import get_bytes, parse_lrc, write_json

CDN = "https://cdn.jsdelivr.net/gh/watagashi-uni/sekai-lyrics@main/lyrics/%04d/game.lrc"
RAW = "https://raw.githubusercontent.com/watagashi-uni/sekai-lyrics/main/lyrics/%04d/game.lrc"


PUNCT = re.compile(r"[\s!！?？、。,.・「」『』（）()\[\]【】♪〜~「」\"'’“”]")


def norm(s):
    """比对用：去掉空白和标点（两边的标点习惯不一样，留着会拉低相似度）"""
    return PUNCT.sub("", unicodedata.normalize("NFKC", s or "").casefold())


def fetch_lrc(mid):
    # 先用 jsDelivr；回源时直接取公开文件，避免 GitHub API 的额度限制。
    try:
        return get_bytes(CDN % mid, tries=3).decode("utf-8-sig")
    except (OSError, HTTPException):
        return get_bytes(RAW % mid, tries=3).decode("utf-8-sig")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=r"C:\huahua")
    ap.add_argument("--ids", default="")
    args = ap.parse_args()

    out_dir = os.path.join(args.site, "assets", "data", "ktv")
    ids = sorted(int(f[:-5]) for f in os.listdir(out_dir) if f.endswith(".json"))
    if args.ids:
        want = {int(x) for x in args.ids.split(",") if x.strip()}
        ids = [i for i in ids if i in want]

    def process(mid):
        path = os.path.join(out_dir, "%d.json" % mid)
        with open(path, encoding="utf-8") as f:
            lyric = json.load(f)
        lines = lyric.get("lines") or []
        if not lines:
            return "无逐行歌词", ""
        if lyric.get("timingSource") == "game.lrc:rebuild":
            return "已有重建", ""

        try:
            lrc = parse_lrc(fetch_lrc(mid), normalize=norm)
        except HTTPError as exc:
            if exc.code == 404:
                return "无 LRC", ""
            return "拉取失败", str(exc)
        except (OSError, HTTPException) as exc:
            return "拉取失败", str(exc)
        if len(lrc) < 3:
            return "LRC 太短", str(len(lrc))
        if lrc != sorted(lrc, key=lambda line: line[0]):
            return "LRC 时间倒退", ""
        if lrc[-1][0] >= lyric["duration"]:
            return "LRC 超出音频时长", "%s >= %s" % (lrc[-1][0], lyric["duration"])

        # 两边的字符流（LRC 里可能有 music... 之类的间奏标记，所以用 diff 对齐）
        our_text = "".join(norm(ln.get("text")) for ln in lines)
        lrc_text = "".join(body for _, body in lrc)
        sm = difflib.SequenceMatcher(None, our_text, lrc_text, autojunk=False)
        ratio = sm.ratio()
        if ratio < 0.9:
            # 文本差异大（不同转录版本）：改用「行级」对齐，能对上的行直接用 LRC 时间
            ours_norm = [norm(ln.get("text")) for ln in lines]
            lrcs = [body for _, body in lrc]
            lsm = difflib.SequenceMatcher(None, ours_norm, lrcs, autojunk=False)
            if lsm.ratio() < 0.55:
                return "文本差异过大", "字 %.2f / 行 %.2f" % (ratio, lsm.ratio())
            times = [None] * len(lines)
            for tag, i1, i2, j1, j2 in lsm.get_opcodes():
                if tag == "equal":
                    for k in range(i2 - i1):
                        t0 = lrc[j1 + k][0]
                        t1 = lrc[j1 + k + 1][0] if j1 + k + 1 < len(lrc) else t0 + 3.0
                        times[i1 + k] = [t0, t1]
                elif tag == "replace" and j1 < len(lrc):
                    t0 = lrc[j1][0]
                    t1 = lrc[j2][0] if j2 < len(lrc) else t0 + 3.0
                    n = i2 - i1
                    for idx in range(n):
                        times[i1 + idx] = [t0 + (t1 - t0) * idx / n, t0 + (t1 - t0) * (idx + 1) / n]
            # 对不上且前后时间已相接时，沿用原轴，避免把遗漏行挤到同一时刻。
            if any(t is None for t in times):
                return "行级对齐有遗漏", "字 %.2f / 行 %.2f" % (ratio, lsm.ratio())
            for ln, (s2, e2) in zip(lines, times):
                ln["start"] = round(s2, 3)
                ln["end"] = round(min(max(e2, s2 + 0.35), lyric["duration"]), 6)
            lyric["timingSource"] = "game.lrc:line"
            write_json(path, lyric)
            return "对齐", "行级"
        opcodes = sm.get_opcodes()

        def to_lrc_pos(p):
            """我们的字符位置 → LRC 字符位置（落在差异区就取最近端点）"""
            for _, i1, i2, j1, j2 in opcodes:
                if i1 <= p < i2:
                    return j1 + (p - i1) * (j2 - j1) / (i2 - i1)
            return len(lrc_text) - 1

        # LRC 每行的字符区间 + 时间
        segs = []
        pos = 0
        for i, (t, body) in enumerate(lrc):
            end_t = lrc[i + 1][0] if i + 1 < len(lrc) else min(t + 4.0, lyric["duration"])
            segs.append((pos, pos + len(body), t, end_t))
            pos += len(body)

        def time_at(offset):
            for (s, e, t0, t1) in segs:
                if s <= offset < e or (offset == e and e == len(lrc_text)):
                    if e == s:
                        return t0
                    return t0 + (min(max(offset - s, 0), e - s) / (e - s)) * (t1 - t0)
            return segs[-1][3] if segs else 0.0

        # 我们的行 → 字符区间 → LRC 位置 → 时间
        pos = 0
        new_times = []
        for ln in lines:
            n = len(norm(ln.get("text")))
            start = time_at(to_lrc_pos(pos))
            end = time_at(to_lrc_pos(pos + max(n - 1, 0)))
            new_times.append([round(start, 3), round(end, 3)])
            pos += n

        # 收尾：让每行至少 0.6 秒，且不超过下一行的开始
        for i in range(len(new_times)):
            nxt = new_times[i + 1][0] if i + 1 < len(new_times) else new_times[i][1] + 1.2
            s, e = new_times[i]
            e = max(e, s + 0.6)
            e = min(e, max(nxt, s + 0.35))
            new_times[i] = [s, round(min(e, lyric["duration"]), 6)]

        for ln, (s, e) in zip(lines, new_times):
            ln["start"], ln["end"] = s, e
        lyric["timingSource"] = "game.lrc"
        write_json(path, lyric)
        return "对齐", "字符流"

    results = {}
    with ThreadPoolExecutor(max_workers=4) as pool:
        for n, (mid, (status, detail)) in enumerate(zip(ids, pool.map(process, ids)), 1):
            results.setdefault(status, []).append(mid)
            if status not in {"对齐", "已有重建"}:
                print("   %-4s %s %s" % (mid, status, detail))
            if n % 50 == 0:
                print("   %d/%d …" % (n, len(ids)))
    for status, mids in results.items():
        print("%s %d 首" % (status, len(mids)))
    if results.get("拉取失败"):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
