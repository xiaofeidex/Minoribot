#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成卡面池 assets/data/ktv-cards.json

每个角色挑 N 张卡，只保留 member_cutout 真的存在的（HEAD 200）。
    python fetch_cards.py --site C:\\huahua --per-char 12
"""
import argparse
import gzip
import json
import os
import time
import urllib.request

CARDS = "https://sekai-world.github.io/sekai-master-db-diff/cards.json"
CUTOUT = "https://assets-esa.unipjsk.com/startapp/character/member_cutout/%s/normal.png"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(req, timeout=90) as r:
        raw = r.read()
        if (r.headers.get("Content-Encoding") or "").lower() == "gzip":
            raw = gzip.decompress(raw)
    return raw


def head_ok(url):
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status == 200
    except Exception:  # noqa: BLE001
        return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=r"C:\huahua")
    ap.add_argument("--per-char", type=int, default=12)
    args = ap.parse_args()

    colors_path = os.path.join(args.site, "assets", "data", "ktv-colors.json")
    with open(colors_path, encoding="utf-8") as f:
        colors = json.load(f)

    print("拉 cards.json …")
    cards = json.loads(get(CARDS).decode("utf-8"))
    print("  共 %d 张卡" % len(cards))

    by_char = {}
    for c in sorted(cards, key=lambda x: -int(x["id"])):
        cid = str(c.get("characterId"))
        if cid not in colors:
            continue
        ab = c.get("assetbundleName")
        if not ab:
            continue
        by_char.setdefault(cid, [])
        if len(by_char[cid]) < args.per_char:
            by_char[cid].append({"id": c["id"], "asset": ab, "rarity": c.get("cardRarityType", "")})

    out = {}
    ok_total = 0
    for cid, items in sorted(by_char.items(), key=lambda kv: int(kv[0])):
        slug = colors[cid]["slug"]
        good = []
        for it in items:
            if head_ok(CUTOUT % it["asset"]):
                good.append(it)
        if good:
            out[slug] = good
            ok_total += len(good)
        print("  %-8s %d/%d" % (slug, len(good), len(items)))
        time.sleep(0.1)

    dst = os.path.join(args.site, "assets", "data", "ktv-cards.json")
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("\n完成：%d 个角色 / %d 张可用，%.1f KB → %s"
          % (len(out), ok_total, os.path.getsize(dst) / 1024, dst))


if __name__ == "__main__":
    main()
