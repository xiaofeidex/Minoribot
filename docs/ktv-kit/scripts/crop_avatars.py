#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""裁 26 个角色的圆形小头像 → assets/img/avatars/<slug>.png

素材：游戏 SD 立绘 character_sd_l/chr_sp_<角色id>.webp（250x200）
     裁头部方框 (36,0)-(214,178)，缩到 96x96，套圆形白底。
    python crop_avatars.py --site C:\\huahua
需要 Pillow：pip install pillow
"""
import argparse
import io
import json
import os
import urllib.request

from PIL import Image, ImageDraw

SD = "https://storage.sekai.best/sekai-jp-assets/character/character_sd_l/chr_sp_%d.webp"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
BOX = (36, 0, 214, 178)
SIZE = 96


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=r"C:\huahua")
    args = ap.parse_args()

    with open(os.path.join(args.site, "assets", "data", "ktv-colors.json"), encoding="utf-8") as f:
        colors = json.load(f)

    out_dir = os.path.join(args.site, "assets", "img", "avatars")
    os.makedirs(out_dir, exist_ok=True)

    ok = 0
    for cid in sorted(colors, key=int):
        slug = colors[cid]["slug"]
        try:
            raw = fetch(SD % int(cid))
        except Exception as exc:  # noqa: BLE001
            print("  %-8s 跳过（%s）" % (slug, exc))
            continue
        im = Image.open(io.BytesIO(raw)).convert("RGBA")
        head = im.crop(BOX).resize((SIZE, SIZE), Image.LANCZOS)
        mask = Image.new("L", (SIZE, SIZE), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, SIZE - 1, SIZE - 1), fill=255)
        canvas = Image.new("RGBA", (SIZE, SIZE), (255, 255, 255, 255))
        canvas.paste(head, (0, 0), mask)
        dst = os.path.join(out_dir, slug + ".png")
        canvas.save(dst, optimize=True, compress_level=9)
        ok += 1
        print("  %-8s %d bytes" % (slug, os.path.getsize(dst)))

    print("\n完成：%d 个头像 → %s" % (ok, out_dir))


if __name__ == "__main__":
    main()
