#!/usr/bin/env python3
"""检查静态 KTV 曲库，可用 --head 2,50,... 抽查音源。"""
import argparse
import json
import math
from collections import Counter
from pathlib import Path
from urllib.request import Request, urlopen

from build_all import ASSETS, GROUP_TAGS, UA


def read_json(path):
    # utf-8 会在解析 JSON 时拒绝 BOM。
    return json.loads(path.read_text(encoding="utf-8"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, required=True)
    parser.add_argument("--head", default="", help="逗号分隔的曲目 ID")
    args = parser.parse_args()

    assets = args.site / "assets"
    data = assets / "data"
    index = read_json(data / "ktv-index.json")
    songs = index["songs"]
    by_id = {s["id"]: s for s in songs}
    files = {p.stem: p for p in (data / "ktv").glob("*.json")}
    assert index["count"] == len(by_id) == len(songs), "索引计数不一致或存在重复 ID"
    # 纯音乐（noLyrics）没有歌词文件；限时下架的旧文件允许留在磁盘上（不在索引里）
    lyric_ids = {str(mid) for mid, s in by_id.items() if not s.get("noLyrics")}
    assert lyric_ids <= set(files), ("索引里标了有歌词的曲目缺歌词文件", sorted(lyric_ids - set(files)))
    extras = set(files) - lyric_ids
    assert all(int(x) not in by_id for x in extras), ("索引里 noLyrics 的曲目不该有歌词文件", sorted(extras))
    no_lyrics = [mid for mid, s in by_id.items() if s.get("noLyrics")]
    for mid in no_lyrics:
        assert by_id[mid].get("lines", 0) == 0, (mid, "noLyrics 却有句数")

    colors = read_json(data / "ktv-colors.json")
    cards = read_json(data / "ktv-cards.json")
    slugs = {p["slug"] for p in colors.values()}
    avatars = {p.stem: p for p in (assets / "img" / "avatars").glob("*.png")}
    assert set(colors) == {str(cid) for cid in range(1, 27)}
    assert slugs == cards.keys() == avatars.keys()
    assert all(cards[slug] and avatars[slug].read_bytes().startswith(b"\x89PNG\r\n\x1a\n") for slug in slugs)
    assert all(card.get("asset") and card.get("id") for pool in cards.values() for card in pool)

    cast, units, versions, timing, split = (Counter() for _ in range(5))
    guests = Counter()
    asset_mismatch = []
    samples = {int(mid) for mid in args.head.split(",") if mid}
    assert samples <= by_id.keys(), "抽查 ID 必须存在于索引"
    for mid, song in by_id.items():
        if song.get("noLyrics") or str(mid) not in files:
            # 纯音乐或上游尚无歌词：没有歌词文件，跳过逐句检查
            assert song.get("noLyrics") or song.get("pendingLyrics"), (mid, "缺歌词文件却未标 noLyrics/pendingLyrics")
            units[song["unit"]] += 1
            continue
        lyric = read_json(files[str(mid)])
        lines = lyric["lines"]
        duration = lyric["duration"]
        performers = lyric["performers"]
        assert lyric["musicId"] == mid and lyric["vocalId"] and duration > 0, mid
        assert lines and song["lines"] == len(lines), mid
        assert song["title"] and song["unit"] in (GROUP_TAGS | {"vocaloid", "other"}), mid
        assert song["audio"].startswith(ASSETS + "/ondemand/music/long/"), (mid, "audio")
        assert song["jacket"].startswith(ASSETS + "/startapp/music/jacket/"), (mid, "jacket")
        if not song["audio"].endswith("/%s.mp3" % lyric["assetbundle"]):
            # 演唱版本不同（例如 index 用 original_song 音源、歌词取自 virtual_singer 版）——记录，不判失败
            asset_mismatch.append((mid, lyric.get("assetbundle"), song["audio"].rsplit("/", 1)[-1]))
        assert song["vocalType"] in {"sekai", "original_song", "another_vocal", "virtual_singer", "instrumental"}, (mid, "vocalType")
        fallback = lyric.get("performerSource") == "sekai-ensemble-fallback" or lyric.get("segFallback") is True
        assert song.get("segFallback", False) == (song["vocalType"] == "sekai" and fallback), mid
        ids = {p["performerId"] for p in performers}
        assert len(ids) == len(performers), (mid, "重复演唱者")
        for p in performers:
            cid = p["characterId"]
            assert p["name"], mid
            if cid is None:
                guests[p["name"]] += 1
            else:
                assert str(cid) in colors, (mid, p)
                cast[cid] += 1
        named_segments = 0
        previous = 0
        for line in lines:
            start, end, body = line["start"], line["end"], line["text"]
            assert math.isfinite(start) and math.isfinite(end) and previous <= start < end, (mid, start, end)
            assert start < duration and body.strip() and line["segments"], mid
            assert all(isinstance(line.get(field, ""), str) for field in ("translation", "romaji")), mid
            assert all(0 <= rb["from"] < rb["to"] <= len(body) and rb["reading"]
                       for rb in line.get("ruby", [])), (mid, "ruby")
            previous = start
            assert set(line.get("performerIds", [])) <= ids, (mid, "行级演唱者")
            for segment in line["segments"]:
                assert isinstance(segment["text"], str) and isinstance(segment["performerIds"], list), mid
                assert set(segment["performerIds"]) <= ids, (mid, "分段演唱者")
                named_segments += bool(segment["performerIds"])
        assert song["introSkip"] == round(min(max(0, lines[0]["start"] - 1.5), 8), 2), mid
        units[song["unit"]] += 1
        versions[song["vocalType"]] += 1
        timing[lyric.get("timingSource", "原时间轴")] += 1
        split["全员兜底" if song.get("segFallback") else "有分唱" if named_segments else "无演唱者分段"] += 1
        if mid in samples:
            assert ids and named_segments, mid
            req = Request(song["audio"], headers={"User-Agent": UA}, method="HEAD")
            with urlopen(req, timeout=20) as response:
                assert response.status == 200, (mid, response.status)
                print("%s %s [%s / %s] %d 行，%d 位，HEAD %d %s" %
                      (mid, song["title"], song["unit"], song["vocalType"], len(lines),
                       len(ids), response.status, response.headers.get_content_type()))

    print("版本", index["version"], "曲目", len(songs), "官方角色", len(cast), "卡面", sum(map(len, cards.values())))
    print("纯音乐(noLyrics)", len(no_lyrics), "首；磁盘上未入库的旧文件", sorted(extras))
    if asset_mismatch:
        print("音源/歌词 assetbundle 不同（已知，不影响）：", asset_mismatch)
    for name, counts in [("团体", units), ("演唱版本", versions), ("分唱", split), ("时间轴", timing), ("客串演唱者", guests)]:
        print(name, dict(sorted(counts.items())))


if __name__ == "__main__":
    main()
