#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""修某首歌：用官方世界版分词 + 原始时间轴，按行序严格对齐

背景：fetch_sekai_lyrics.py 默认按「文本」对齐，遇到副歌重复句（同一句出现两次）
会配错时间。这个脚本改成按「行号」对齐，专门修这类歌。

用法：python fix_by_index.py --site C:\\huahua --id 361
"""
import argparse
import json
import os
import urllib.request

MASTER = "https://jp-master.unipjsk.com"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
EX = "https://translation.exmeaning.com/files/translation/lyrics/music_%d.json"


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(req, timeout=60) as r:
        raw = r.read()
        if (r.headers.get("Content-Encoding") or "").lower() == "gzip":
            import gzip
            raw = gzip.decompress(raw)
    return raw


def get_json_ps(url):
    """jp-master 是 brotli，本地没有 brotli 模块时用 PowerShell 兜底"""
    try:
        import brotli  # noqa: F401
        raw = get(url)
        return json.loads(raw.decode("utf-8"))
    except ImportError:
        import subprocess
        import shutil
        import tempfile
        exe = shutil.which("pwsh") or shutil.which("powershell")
        tmp = os.path.join(tempfile.gettempdir(), "_fix_lyrics.tmp")
        script = (
            "$h=[System.Net.Http.HttpClientHandler]::new();"
            "$h.AutomaticDecompression=[System.Net.DecompressionMethods]::All;"
            "$c=[System.Net.Http.HttpClient]::new($h);"
            "$c.Timeout=[TimeSpan]::FromSeconds(90);"
            "$s=$c.GetStringAsync('%s').Result;"
            "[IO.File]::WriteAllText('%s',$s,[Text.UTF8Encoding]::new($false))" % (url, tmp)
        )
        subprocess.run([exe, "-NoProfile", "-Command", script], check=True)
        with open(tmp, encoding="utf-8") as f:
            return json.load(f)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=r"C:\huahua")
    ap.add_argument("--id", type=int, required=True)
    args = ap.parse_args()

    mid = args.id
    path = os.path.join(args.site, "assets", "data", "ktv", "%d.json" % mid)

    print("[1/3] 取原始时间轴（jp-master）…")
    version = get_json_ps(MASTER + "/api/version")["dataVersion"]
    idx = get_json_ps("%s/lyrics/version.json" % MASTER)["songs"]
    orig = get_json_ps("%s/lyrics/%d.%s.json" % (MASTER, mid, idx[str(mid)]))
    orig_lines = sorted(orig.get("lines") or [], key=lambda x: x.get("start") or 0)
    print("      原始 %d 行" % len(orig_lines))

    print("[2/3] 取世界版分词（exmeaning）…")
    data = json.loads(get(EX % mid).decode("utf-8"))
    rend = next((r for r in data.get("renditions") or []
                 if r.get("kind") == "sekai" or "SEKAI" in (r.get("label") or "").upper()), None)
    if not rend:
        raise SystemExit("这首歌没有世界版渲染")
    ex_lines = sorted(rend["game"]["lines"], key=lambda x: x.get("order", 0))
    print("      世界版 %d 行" % len(ex_lines))
    if len(ex_lines) != len(orig_lines):
        raise SystemExit("行数不一致（%d vs %d），不能按行号对齐" % (len(ex_lines), len(orig_lines)))

    print("[3/3] 按行号对齐写回 …")
    new_lines = []
    for old, rl in zip(orig_lines, ex_lines):
        jp = rl.get("japanese") or ""
        segs = [{"text": s.get("text") or "", "performerIds": list(s.get("performerIds") or [])}
                for s in (rl.get("segments") or [])]
        if not segs:
            segs = [{"text": jp, "performerIds": []}]

        ruby = []
        pos = 0
        for seg in rl.get("segments") or []:
            has_ruby = bool(seg.get("ruby"))
            for tok in seg.get("ruby") or []:
                t = tok.get("text") or ""
                if tok.get("reading") and jp[pos:pos + len(t)] == t:
                    ruby.append({"from": pos, "to": pos + len(t), "reading": tok["reading"]})
                pos += len(t)
            if not has_ruby:
                pos += len(seg.get("text") or "")

        line = {
            "start": old.get("start", 0),
            "end": old.get("end", 0),
            "text": jp,
            "translation": rl.get("zh-CN") or "",
            "segments": segs,
            "performerIds": [],
        }
        if ruby:
            line["ruby"] = ruby
        # 罗马音只在原文完全一致时继承
        if (old.get("text") or "").replace(" ", "") == jp.replace(" ", "") and old.get("romaji"):
            line["romaji"] = old["romaji"]
        new_lines.append(line)

    performers = []
    for p in rend.get("performers") or []:
        try:
            cid = int(str(p.get("performerId")).split("-")[-1])
        except Exception:  # noqa: BLE001
            continue
        performers.append({"performerId": p.get("performerId"),
                           "name": p.get("name") or str(cid),
                           "characterId": cid})

    out = dict(orig)
    out["performers"] = performers
    out["lines"] = new_lines
    out["performerSource"] = "exmeaning-sekai"
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("完成：%s（%d 行，%d 位演唱者）" % (path, len(new_lines), len(performers)))


if __name__ == "__main__":
    main()
