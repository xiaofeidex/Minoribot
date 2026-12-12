#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""用「世界版（SEKAI Version）」的逐句分词覆盖歌词文件

数据源：pjsk.moe（Moesekai）背后的翻译/歌词接口
        https://translation.exmeaning.com/files/translation/lyrics/music_<id>.json
        里面 renditions[] 按演唱版本分开，kind == "sekai" 的就是世界版，带逐句 performerIds。

用法：
    python fetch_sekai_lyrics.py --site C:\\huahua                # 处理 assets/data/ktv 下所有歌
    python fetch_sekai_lyrics.py --site C:\\huahua --ids 188,366
    python fetch_sekai_lyrics.py --site C:\\huahua --dry-run      # 只看哪些歌有世界版分词

规则：
    - 只替换 performers / lines[].segments / ruby / translation
    - 时间轴沿用原文件，重复句按行序；拆行和合行在相邻匹配点之间分配
    - 仅处理 KTV 索引中已选用世界版的曲目
"""
import argparse
import difflib
import json
import os
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError

from build_all import get_json, write_json

SRC = "https://translation.exmeaning.com/files/translation/lyrics/music_%d.json"


def cid_of(performer_id):
    """歌唱者-06 → 6"""
    prefix, _, number = (performer_id or "").partition("-")
    if prefix == "歌唱者" and number.isascii() and number.isdigit() and int(number) in range(1, 27):
        return int(number)
    return None


def norm(s):
    return "".join((s or "").split())


def ruby_from_tokens(segments, text):
    """把分段里的 ruby token 列表换算成按整行下标的 {from,to,reading}"""
    out = []
    pos = 0
    for seg in segments:
        for tok in seg.get("ruby") or []:
            t = tok.get("text") or ""
            reading = tok.get("reading")
            if reading and pos + len(t) <= len(text):
                if text[pos:pos + len(t)] == t:
                    out.append({"from": pos, "to": pos + len(t), "reading": reading})
            pos += len(t)
        # 段里没有 ruby 字段时，也要把文本长度算进去
        if not seg.get("ruby"):
            pos += len(seg.get("text") or "")
    return out


def align_lines(old_lines, rend_lines, duration):
    if len(old_lines) == len(rend_lines):
        blocks = [("equal", 0, len(old_lines), 0, len(rend_lines))]
    else:
        old_text = [norm(line.get("text")) for line in old_lines]
        new_text = [norm(line.get("japanese")) for line in rend_lines]
        blocks = difflib.SequenceMatcher(None, old_text, new_text, autojunk=False).get_opcodes()
    for _, i1, i2, j1, j2 in blocks:
        count = j2 - j1
        if i2 - i1 == count:
            for line in old_lines[i1:i2]:
                yield line["start"], line.get("end") or line["start"] + 1, line
        elif count:
            if i2 > i1:
                start = old_lines[i1]["start"]
                end = old_lines[i2 - 1].get("end") or old_lines[i2 - 1]["start"] + 1
                end = min(end, old_lines[i2]["start"] if i2 < len(old_lines) else duration)
            else:
                previous = old_lines[i1 - 1] if i1 else {}
                start = previous.get("end") or previous.get("start", 0)
                end = old_lines[i1]["start"] if i1 < len(old_lines) else duration
                start = min(start, end)
            for i in range(count):
                yield (round(start + (end - start) * i / count, 3),
                       round(start + (end - start) * (i + 1) / count, 3), {})


def apply_rendition(lyric, rendition):
    performers = []
    for p in rendition.get("performers") or []:
        pid = p.get("performerId")
        cid = cid_of(pid)
        if pid:
            performers.append({"performerId": pid, "name": p.get("name") or pid, "characterId": cid})
    known = {p["performerId"] for p in performers}
    rend_lines = sorted((rendition.get("game") or {}).get("lines") or [], key=lambda line: line.get("order", 0))
    if not known or not rend_lines:
        return False

    old_lines = lyric["lines"]
    new_lines = []
    annotated = False
    for rl, (start, end, src) in zip(rend_lines, align_lines(old_lines, rend_lines, lyric["duration"])):
        jp = rl.get("japanese") or ""
        source_segments = rl.get("segments") or []
        segs = [{"text": s.get("text") or "", "performerIds": list(s.get("performerIds") or [])}
                for s in source_segments]
        trailing_ids = list(rl.get("trailingPerformerIds") or [])
        if not any(s["performerIds"] for s in segs):
            segs = [{"text": jp, "performerIds": trailing_ids}]
        used = {pid for s in segs for pid in s["performerIds"]}
        if used - known or not jp.strip():
            return False
        annotated |= bool(used)
        line = {
            "start": start,
            "end": max(end, round(start + 0.001, 3)),
            "text": jp,
            "translation": rl.get("zh-CN") or "",
            "segments": segs,
            "performerIds": [],
        }
        rb = ruby_from_tokens(source_segments, jp)
        if not rb and src.get("text") == jp:
            rb = src.get("ruby")
        if rb:
            line["ruby"] = rb
        if norm(src.get("text")) == norm(jp) and src.get("romaji"):
            line["romaji"] = src["romaji"]
        if src.get("text") == jp and src.get("words"):
            line["words"] = src["words"]
        new_lines.append(line)

    if not annotated:
        return False
    if [norm(l.get("text")) for l in old_lines] != [norm(l["text"]) for l in new_lines]:
        lyric.pop("timingSource", None)
    lyric.update(performers=performers, lines=new_lines, performerSource="exmeaning-sekai")
    lyric.pop("segFallback", None)
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=r"C:\huahua")
    ap.add_argument("--ids", default="")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    data_dir = os.path.join(args.site, "assets", "data")
    with open(os.path.join(data_dir, "ktv-index.json"), encoding="utf-8") as f:
        songs = json.load(f)["songs"]
    want = {int(x) for x in args.ids.split(",") if x.strip()}
    selected = [s for s in songs if not want or s["id"] in want]
    ids = [s["id"] for s in selected if s["vocalType"] == "sekai"]

    def process(mid):
        path = os.path.join(data_dir, "ktv", "%d.json" % mid)
        with open(path, encoding="utf-8") as f:
            lyric = json.load(f)
        if lyric.get("performerSource") == "exmeaning-sekai":
            return "已有分唱"
        try:
            data = get_json(SRC % mid)
        except HTTPError as exc:
            if exc.code == 404:
                return "无文件"
            return "拉取失败：%s" % exc
        except (OSError, ValueError) as exc:
            return "拉取失败：%s" % exc
        rend = next((r for r in data.get("renditions") or [] if r.get("kind") == "sekai"), None)
        if not rend or not apply_rendition(lyric, rend):
            return "无可用世界版分唱"
        if not args.dry_run:
            write_json(path, lyric)
        return "覆盖"

    results = {}
    with ThreadPoolExecutor(max_workers=4) as pool:
        for mid, status in zip(ids, pool.map(process, ids)):
            results.setdefault(status, []).append(mid)
            if status != "已有分唱":
                print("  %-4s %s" % (mid, status))
    print("\n非世界版跳过 %d 首；世界版 %d 首" % (len(selected) - len(ids), len(ids)))
    for status, mids in results.items():
        print("%s %d 首" % (status, len(mids)))
    if any(status.startswith("拉取失败") for status in results):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
