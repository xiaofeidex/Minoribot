#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""用游戏 LRC 的文本和时间轴**重建**一首歌的歌词，再从旧数据里继承分词

适用：我们手上的歌词文本和游戏官方 LRC 差异太大（不同的转录版本、错字），
导致时间轴对不齐、而且行数也不一样。

做法：
    - 行文本、起止时间：全部以 game.lrc 为准
    - 分词 / 翻译 / 注音：按「文本相似度」从旧数据里挑最接近的一行继承
    - 找不到对应的行：分词记为该曲全员，翻译留空

用法：python rebuild_from_lrc.py --site C:\\huahua --id 405
"""
import argparse
import difflib
import json
import os

from build_all import write_json
from retime_from_lrc import fetch_lrc, norm, parse_lrc


def rebuild(path, lrc, is_sekai):
    with open(path, encoding="utf-8") as f:
        lyric = json.load(f)
    old_lines = lyric.get("lines") or []
    cast = [p["performerId"] for p in lyric.get("performers") or []]
    duration = lyric["duration"]
    lrc = sorted(lrc, key=lambda row: row[0])
    if len(lrc) < 3 or lrc[-1][0] >= duration:
        raise ValueError("LRC 行数或时间轴不适用于此音频")

    used = set()
    new_lines = []
    fallback = 0
    for i, (t, body) in enumerate(lrc):
        end = lrc[i + 1][0] if i + 1 < len(lrc) else min(t + 4.0, duration)
        # 文本同样接近时，按旧时间轴取最近一次出现的歌词。
        match = (0.0, float("-inf"), -1)
        nb = norm(body)
        for k, ol in enumerate(old_lines):
            if k in used:
                continue
            r = difflib.SequenceMatcher(None, nb, norm(ol.get("text"))).ratio()
            match = max(match, (r, -abs(ol["start"] - t), k))
        best_r, _, best = match
        line = {"start": round(t, 3), "end": round(min(max(end, t + 0.05), duration), 3),
                "text": body, "translation": "", "performerIds": []}
        if best_r >= 0.75:
            used.add(best)
            src = old_lines[best]
            line["translation"] = src.get("translation") or ""
            segments = src.get("segments") or []
            singer_sets = {tuple(s.get("performerIds") or []) for s in segments}
            if segments and src["text"] == body and norm("".join(s["text"] for s in segments)) == nb:
                line["segments"] = segments
                if src.get("ruby"):
                    line["ruby"] = src["ruby"]
            elif len(singer_sets) == 1:
                line["segments"] = [{"text": body, "performerIds": list(singer_sets.pop())}]
            if norm(src["text"]) == nb and src.get("romaji"):
                line["romaji"] = src["romaji"]
        if "segments" not in line:
            line["segments"] = [{"text": body, "performerIds": cast if is_sekai or len(cast) == 1 else []}]
            fallback += 1
        new_lines.append(line)

    lyric["lines"] = new_lines
    lyric["timingSource"] = "game.lrc:rebuild"
    if is_sekai and fallback and len(cast) > 1:
        lyric["segFallback"] = True
    write_json(path, lyric)
    print("%s：重建 %d 行（旧 %d 行），其中 %d 行使用演唱名单" %
          (os.path.basename(path), len(new_lines), len(old_lines), fallback))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=r"C:\huahua")
    ap.add_argument("--id", type=int, required=True)
    args = ap.parse_args()

    data_dir = os.path.join(args.site, "assets", "data")
    with open(os.path.join(data_dir, "ktv-index.json"), encoding="utf-8") as f:
        song = next(s for s in json.load(f)["songs"] if s["id"] == args.id)
    lrc = parse_lrc(fetch_lrc(args.id), normalize=str.strip)
    rebuild(os.path.join(data_dir, "ktv", "%d.json" % args.id), lrc, song["vocalType"] == "sekai")


if __name__ == "__main__":
    main()
