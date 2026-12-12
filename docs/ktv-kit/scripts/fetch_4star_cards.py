#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把每个角色的**全部四星卡面**补进 KTV 卡面池（assets/data/ktv-cards.json）

做法：
    1. 拉 sekai-master-db-diff/cards.json（含 cardRarityType / characterId / assetbundleName）
    2. 每个角色筛出 rarity_4，按 id 倒序（新卡在前）
    3. HEAD 校验 member_cutout/<assetbundle>/normal.png 真的存在
    4. 与现有池合并（已有的生日/三星等保留，只做去重）

用法：
    python fetch_4star_cards.py --site C:\\huahua            # 全 26 角色
    python fetch_4star_cards.py --site C:\\huahua --dry-run  # 只看会补多少张
"""
import argparse
import gzip
import json
import os
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

CARDS = "https://sekai-world.github.io/sekai-master-db-diff/cards.json"
CUTOUT = "https://assets-esa.unipjsk.com/startapp/character/member_cutout/%s/normal.png"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"


def get(url, tries=3):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "gzip"})
            with urllib.request.urlopen(req, timeout=120) as r:
                raw = r.read()
                if (r.headers.get("Content-Encoding") or "").lower() == "gzip":
                    raw = gzip.decompress(raw)
            return raw
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(1.0 * (i + 1))
    raise RuntimeError("%s: %s" % (url, last))


def head_ok(asset):
    url = CUTOUT % asset
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return asset if r.status == 200 else None
    except Exception:  # noqa: BLE001
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=r"C:\huahua")
    ap.add_argument("--workers", type=int, default=12)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    colors_path = os.path.join(args.site, "assets", "data", "ktv-colors.json")
    pool_path = os.path.join(args.site, "assets", "data", "ktv-cards.json")
    colors = json.load(open(colors_path, encoding="utf-8"))
    slug_of = {str(cid): info["slug"] for cid, info in colors.items()}
    existing = json.load(open(pool_path, encoding="utf-8")) if os.path.exists(pool_path) else {}

    print("拉 cards.json …")
    cards = json.loads(get(CARDS).decode("utf-8"))
    print("  共 %d 张卡" % len(cards))

    # 每个角色的四星卡（按 id 倒序）
    want = {}
    for c in cards:
        if c.get("cardRarityType") != "rarity_4":
            continue
        cid = str(c.get("characterId"))
        if cid not in slug_of:
            continue
        ab = c.get("assetbundleName")
        if not ab:
            continue
        want.setdefault(cid, []).append({"id": int(c["id"]), "asset": ab, "rarity": "rarity_4"})
    for cid in want:
        want[cid].sort(key=lambda x: -x["id"])
    total_want = sum(len(v) for v in want.values())
    print("  四星卡（26 角色）: %d 张" % total_want)

    # 已有池里的 asset，避免重复校验
    have = {}
    for slug, arr in existing.items():
        for it in arr:
            have[it["asset"]] = True

    todo = []
    for cid, arr in want.items():
        for it in arr:
            if it["asset"] not in have:
                todo.append(it)
    print("  待补（尚未在池里的）: %d 张，开始 HEAD 校验" % len(todo))

    if args.dry_run:
        return

    ok = {}
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=args.workers) as ex:
        for i, asset in enumerate(ex.map(lambda it: head_ok(it["asset"]), todo), 1):
            if asset:
                ok[asset] = True
            if i % 100 == 0:
                print("    %d/%d …" % (i, len(todo)))
    print("  校验完成：可用 %d / %d，用时 %.1fs" % (len(ok), len(todo), time.time() - t0))

    # 合并
    out = {}
    for cid, arr in want.items():
        slug = slug_of[cid]
        keep = list(existing.get(slug) or [])
        seen = {it["asset"] for it in keep}
        for it in arr:
            if it["asset"] in seen:
                continue
            if it["asset"] not in ok:
                continue
            keep.append(it)
            seen.add(it["asset"])
        out[slug] = keep
    # 保留原有但不在 26 角色里的（理论上没有）
    for slug, arr in existing.items():
        if slug not in out:
            out[slug] = arr

    with open(pool_path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))

    total = sum(len(v) for v in out.values())
    print("完成：%d 个角色 / %d 张卡面 → %s" % (len(out), total, pool_path))
    short = sorted(((slug, len(v)) for slug, v in out.items()), key=lambda x: x[1])[:6]
    print("  最少的几个：", ", ".join("%s=%d" % x for x in short))


if __name__ == "__main__":
    main()
