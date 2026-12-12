#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""重建 ktv-index.json：以游戏官方 master 为准，对齐 unipjsk 的 738 首

要点：
    1. 曲目清单 = musicTags 里打过标签的曲目 - 限时下架曲（limitedTimeMusics）
    2. unit 标签直接用官方 musicTag（之前按演唱角色推断，导致 39 首错标、MMJ 少算 12 首）
    3. 纯音乐曲目（instrumental，14 首）也入库，标记 noLyrics，列表里显示「纯音乐」
    4. 新增 difficulties（easy..master 的等级与物量），供前端做难度筛选与谱面跳转

用法：
    python rebuild_index.py --site C:\\huahua
"""
import argparse
import json
import os
import time
import urllib.request

MASTER = "https://jp-master.unipjsk.com"
ASSET = "https://assets-esa.unipjsk.com"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
DIFFS = ["easy", "normal", "hard", "expert", "master"]


def get_json(url, tries=3):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=90) as r:
                raw = r.read()
                if (r.headers.get("Content-Encoding") or "").lower() == "br":
                    import brotli
                    raw = brotli.decompress(raw)
            return json.loads(raw.decode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(1.0 * (i + 1))
    raise RuntimeError("%s: %s" % (url, last))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=r"C:\huahua")
    args = ap.parse_args()

    idx_path = os.path.join(args.site, "assets", "data", "ktv-index.json")
    ktv_dir = os.path.join(args.site, "assets", "data", "ktv")
    old = {"songs": []}
    if os.path.exists(idx_path):
        with open(idx_path, encoding="utf-8") as f:
            old = json.load(f)
    old_map = {int(s["id"]): s for s in old.get("songs") or []}

    print("[1/4] 版本与 master …")
    version = get_json(MASTER + "/api/version")["dataVersion"]
    base = "%s/api/master/%s" % (MASTER, version)
    musics = get_json(base + "/musics")
    tags = get_json(base + "/musicTags")
    vocal = get_json(base + "/musicVocals")
    diffs = get_json(base + "/musicDifficulties")
    limited = get_json(base + "/limitedTimeMusics")
    chars = get_json(base + "/gameCharacters")
    char_units = get_json(base + "/gameCharacterUnits")
    print("      musics=%d tags=%d vocals=%d diffs=%d limited=%d"
          % (len(musics), len(tags), len(vocal), len(diffs), len(limited)))

    print("[2/4] 计算曲目清单 …")
    tag_ids = sorted({int(t["musicId"]) for t in tags})
    limited_ids = {int(x["musicId"]) for x in limited}
    official = [mid for mid in tag_ids if mid not in limited_ids]
    # 一首歌可能挂多个标签（例如 夜に駆ける 同时有 6 个团的翻唱版本）
    tags_of = {}
    for t in tags:
        if t["musicTag"] != "all":
            tags_of.setdefault(int(t["musicId"]), []).append(t["musicTag"])
    # 角色 → 团（21-26 号虚拟歌手归 vocaloid）
    cid_unit = {int(x["gameCharacterId"]): x["unit"] for x in char_units}
    UNIT_ALIAS = {
        "light_sound": "light_music_club",
        "idol": "idol",
        "street": "street",
        "theme_park": "theme_park",
        "school_refusal": "school_refusal",
        "piapro": "vocaloid",
    }
    music_of = {int(m["id"]): m for m in musics}
    vocals_by = {}
    for v in vocal:
        vocals_by.setdefault(int(v["musicId"]), []).append(v)
    diffs_by = {}
    for d in diffs:
        diffs_by.setdefault(int(d["musicId"]), []).append(d)
    print("      官方曲目 %d 首（标签 %d − 限时 %d）" % (len(official), len(tag_ids), len(limited_ids)))

    print("[3/4] 组装索引 …")
    songs = []
    added, dropped = [], []
    for mid in official:
        m = music_of.get(mid) or {}
        vs = vocals_by.get(mid) or []
        by_type = {}
        for v in vs:
            by_type.setdefault(v.get("musicVocalType"), v)

        def ab(t):
            v = by_type.get(t)
            return v.get("assetbundleName") if v else None

        audio_ab = ab("sekai") or ab("original_song") or ab("instrumental") or (vs[0].get("assetbundleName") if vs else None)
        vocal_type = ("sekai" if ab("sekai") else
                      "original_song" if ab("original_song") else
                      (vs[0].get("musicVocalType") if vs else ""))

        # 展示用的代表团：优先看世界版是谁在唱，其次退回标签
        tags_list = tags_of.get(mid) or ["other"]
        sek = by_type.get("sekai")
        rep_unit = None
        if sek:
            units = []
            for ch in sek.get("characters") or []:
                cid = int(ch.get("characterId") or 0)
                u = UNIT_ALIAS.get(cid_unit.get(cid, ""), None)
                if u and u != "vocaloid":
                    units.append(u)
            if units:
                rep_unit = max(set(units), key=units.count)
        if rep_unit not in tags_list:
            rep_unit = next((t for t in tags_list if t != "vocaloid"), tags_list[0])

        jacket_ab = m.get("assetbundleName") or ("jacket_s_%d" % mid)
        entry = {
            "id": mid,
            "title": m.get("title") or "",
            "pronunciation": m.get("pronunciation") or "",
            "composer": m.get("composer") or "",
            "lyricist": m.get("lyricist") or "",
            "arranger": m.get("arranger") or "",
            "unit": rep_unit,
            "jacket": "%s/startapp/music/jacket/%s/%s.png" % (ASSET, jacket_ab, jacket_ab),
            "audio": ("%s/ondemand/music/long/%s/%s.mp3" % (ASSET, audio_ab, audio_ab)) if audio_ab else "",
            "vocalType": vocal_type,
            "tags": tags_list,
            # 谱面试听（chartview）用的是虚拟歌手版音源，纯音乐用 instrumental
            "chartBgm": ab("original_song") or ab("instrumental") or audio_ab,
        }

        ds = sorted(diffs_by.get(mid) or [], key=lambda d: DIFFS.index(d["musicDifficulty"])
                    if d["musicDifficulty"] in DIFFS else 99)
        if ds:
            entry["difficulties"] = [{"difficulty": d["musicDifficulty"],
                                      "level": d["playLevel"],
                                      "noteCount": d.get("totalNoteCount")} for d in ds]

        prev = old_map.get(mid)
        if prev:
            for k in ("introSkip", "lines", "bpm", "segFallback", "performerSource"):
                if k in prev:
                    entry[k] = prev[k]
        # 兜底：索引里若没有旧数据（例如旧索引被清空过），直接从歌词文件里数句数 / 算前奏跳过
        lyric_file = os.path.join(ktv_dir, "%d.json" % mid)
        if os.path.exists(lyric_file) and not entry.get("lines"):
            try:
                lyr = json.load(open(lyric_file, encoding="utf-8"))
                lns = lyr.get("lines") or []
                entry["lines"] = len(lns)
                if lns and not entry.get("introSkip"):
                    entry["introSkip"] = round(min(max((lns[0].get("start") or 8.0) - 1.5, 0.0), 8.0), 2)
            except Exception:  # noqa: BLE001
                pass
        if not entry.get("lines"):
            entry["lines"] = 0
        if not os.path.exists(lyric_file):
            # 没有歌词文件时再分两种：本来就没唱的（纯音乐）vs 有唱但上游还没出歌词
            if vocal_type in ("instrumental", ""):
                entry["noLyrics"] = True
            else:
                entry["pendingLyrics"] = True
        songs.append(entry)
        if not prev:
            added.append(mid)
    for mid in old_map:
        if mid not in set(official):
            dropped.append(mid)

    songs.sort(key=lambda s: s["id"])
    out = {
        "version": version,
        "count": len(songs),
        "songs": songs,
    }
    with open(idx_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))

    print("[4/4] 完成：%d 首" % len(songs))
    if added:
        print("      新增 %d 首：%s" % (len(added), ",".join(map(str, added))))
    if dropped:
        print("      移除 %d 首（限时下架）：%s" % (len(dropped), ",".join(map(str, dropped))))
    nolrc = [s["id"] for s in songs if s.get("noLyrics")]
    print("      纯音乐/无歌词 %d 首：%s" % (len(nolrc), ",".join(map(str, nolrc))))
    from collections import Counter
    c = Counter(s["unit"] for s in songs)
    print("      unit 分布：" + ", ".join("%s=%d" % (k, v) for k, v in c.most_common()))


if __name__ == "__main__":
    main()
