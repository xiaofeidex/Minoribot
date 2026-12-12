#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""花花Bot · KTV 歌词数据构建（索引 + 每首歌歌词 + 音频映射）

用法：
    python build_all.py --site C:\\huahua              # 全量（700+ 首，约 15~40 分钟）
    python build_all.py --site C:\\huahua --limit 5    # 先跑 5 首验证
    python build_all.py --site C:\\huahua --ids 550,797
    python build_all.py --site C:\\huahua --index-only # 只生成索引

产物（相对 --site）：
    assets/data/ktv/<id>.json     每首歌的歌词（原样保存，前端直接读）
    assets/data/ktv-index.json    歌曲索引（列表页 + 播放器元数据）

依赖：标准库即可；但 jp-master 强制 brotli 压缩，所以要么
      pip install brotli
      要么在 Windows 上自动回退用 PowerShell/.NET 的 HttpClient 解压。
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import urllib.error
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from http.client import HTTPException

MASTER = "https://jp-master.unipjsk.com"
LYRICS = MASTER + "/lyrics"
ASSETS = "https://assets-esa.unipjsk.com"

try:
    import brotli  # noqa: F401
    HAVE_BROTLI = True
except ImportError:
    HAVE_BROTLI = False

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
GROUP_TAGS = {"idol", "light_music_club", "street", "theme_park", "school_refusal"}
REQUEST_LOCK = threading.Lock()
NEXT_REQUEST = 0.0
LRC_TIME = re.compile(r"^\[(\d+):(\d+(?:\.\d+)?)\](.*)$")


# --------------------------------------------------------------------------- 下载
def _http_bytes(url, timeout=20):
    global NEXT_REQUEST
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "gzip, br"})
    with REQUEST_LOCK:
        time.sleep(max(0, NEXT_REQUEST - time.monotonic()))
        NEXT_REQUEST = time.monotonic() + (0.5 if url.startswith(MASTER + "/") else 0.3)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read()
        enc = (r.headers.get("Content-Encoding") or "").lower()
        if r.headers.get_content_type() == "text/html":
            raise UnexpectedResponse("HTTP %s 返回 HTML" % r.status)
    if enc == "gzip":
        import gzip
        raw = gzip.decompress(raw)
    elif enc == "br":
        if not HAVE_BROTLI:
            raise RuntimeError("server returned brotli")
        raw = brotli.decompress(raw)
    return raw


def _ps_get(url):
    """Windows 兜底：用 .NET HttpClient（自动解 brotli）取文本。"""
    exe = shutil.which("pwsh") or shutil.which("powershell")
    if not exe:
        raise RuntimeError("没有 brotli 模块，也没有 PowerShell 可用")
    tmp = os.path.join(os.environ.get("TEMP", "."), "_ktv_fetch.tmp")
    if os.path.exists(tmp):
        os.remove(tmp)
    script = (
        "$h=[System.Net.Http.HttpClientHandler]::new();"
        "$h.AutomaticDecompression=[System.Net.DecompressionMethods]::All;"
        "$c=[System.Net.Http.HttpClient]::new($h);"
        "$c.Timeout=[TimeSpan]::FromSeconds(90);"
        "$s=$c.GetStringAsync('%s').Result;"
        "[IO.File]::WriteAllText('%s',$s,[Text.UTF8Encoding]::new($false))" % (url, tmp)
    )
    subprocess.run([exe, "-NoProfile", "-Command", script],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    with open(tmp, encoding="utf-8") as f:
        return f.read()


class UnexpectedResponse(OSError):
    pass


def get_bytes(url, tries=4, decode=None):
    global NEXT_REQUEST
    for attempt in range(tries):
        try:
            raw = _http_bytes(url)
            return decode(raw) if decode else raw
        except (UnexpectedResponse, UnicodeError, json.JSONDecodeError) as exc:
            if attempt + 1 == tries:
                raise UnexpectedResponse("%s：%s" % (url, exc)) from exc
            delay = 20 * (attempt + 1)
            with REQUEST_LOCK:
                NEXT_REQUEST = max(NEXT_REQUEST, time.monotonic() + delay)
            print("      %s 返回非预期内容，等待 %d 秒后重试（%s）" % (url, delay, exc))
            time.sleep(delay)
        except (OSError, HTTPException) as exc:
            if isinstance(exc, urllib.error.HTTPError) and exc.code not in (408, 429, 500, 502, 503, 504):
                raise
            delay = 2 ** attempt
            if isinstance(exc, urllib.error.HTTPError) and exc.code in (429, 503):
                retry_after = exc.headers.get("Retry-After", "")
                if retry_after.isdigit():
                    delay = max(delay, int(retry_after))
                elif retry_after:
                    try:
                        date = parsedate_to_datetime(retry_after)
                        delay = max(delay, (date - datetime.now(timezone.utc)).total_seconds())
                    except (TypeError, ValueError):
                        pass
                with REQUEST_LOCK:
                    NEXT_REQUEST = max(NEXT_REQUEST, time.monotonic() + delay)
            if attempt + 1 == tries:
                raise
            time.sleep(delay)


def get_json(url, tries=4):
    if HAVE_BROTLI or not url.startswith(MASTER):
        return get_bytes(url, tries, decode=lambda raw: json.loads(raw.decode("utf-8-sig")))
    return json.loads(_ps_get(url))


def write_json(path, data):
    # 同目录替换，避免中断后留下半份 JSON。
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=os.path.dirname(path),
                                     delete=False) as f:
        tmp = f.name
        try:
            json.dump(data, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
            f.close()
            os.replace(tmp, path)
        finally:
            if os.path.exists(tmp):
                f.close()
                os.unlink(tmp)


def primary_unit(tags):
    groups = tags & GROUP_TAGS
    if len(groups) == 1:
        return next(iter(groups))
    if groups or "other" in tags:
        return "other"
    return "vocaloid" if "vocaloid" in tags else "other"


def parse_lrc(text, normalize=str.strip):
    rows = []
    for line in text.splitlines():
        match = LRC_TIME.match(line.strip())
        if match and (body := normalize(match[3])):
            rows.append((round(int(match[1]) * 60 + float(match[2]), 3), body))
    return rows


def legacy_lines(lyric):
    """旧格式的 LRC 保留了逐句正文，其他字段按时间和原文提供补充数据。"""
    duration = lyric["duration"]
    cues = [(t, body) for t, body in parse_lrc(lyric.get("lrc") or "") if 0 <= t < duration]
    cues.sort(key=lambda cue: cue[0])
    translations = dict(parse_lrc(lyric.get("translationLrc") or ""))
    annotations = defaultdict(dict)
    for key, field in (("wordLines", "words"), ("rubyLines", "ruby"), ("romajiLines", "romaji")):
        for row in lyric.get(key) or []:
            if row.get("cueStart") is not None and row.get(field):
                annotations[round(row["cueStart"], 3), row.get("text", "").strip()][field] = row[field]
    ends = {}
    for row in (lyric.get("wordLines") or []) + (lyric.get("lineTimings") or []):
        if row.get("cueStart") is not None and row.get("end"):
            ends[round(row["cueStart"], 3), row.get("text", "").strip()] = row["end"]

    lines = []
    for i, (start, body) in enumerate(cues):
        following = cues[i + 1][0] if i + 1 < len(cues) else start + 4
        end = min(max(ends.get((start, body), following), start + 0.05), duration)
        lines.append({
            "start": start, "end": round(end, 6), "text": body,
            "translation": translations.get(start, ""), "performerIds": [],
            **annotations[start, body],
        })
    return lines


def get_cast(vocal, chars, guests):
    performers = {}
    for c in vocal.get("characters") or []:
        cid = c.get("characterId")
        if c.get("characterType") == "game_character" and cid in chars:
            pid = "歌唱者-%02d" % cid
            performers[pid] = {"performerId": pid, "name": chars[cid], "characterId": cid}
        elif c.get("characterType") == "outside_character" and cid in guests:
            pid = "外部歌唱者-%02d" % cid
            performers[pid] = {"performerId": pid, "name": guests[cid], "characterId": None}
    return list(performers.values())


# --------------------------------------------------------------------------- 主流程
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=r"C:\huahua")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--ids", default="")
    ap.add_argument("--index-only", action="store_true")
    ap.add_argument("--force", action="store_true", help="重新拉已有歌词")
    ap.add_argument("--max-intro", type=float, default=8.0,
                    help="最多自动跳过多少秒前奏（默认 8，避免把长前奏整段跳掉）")
    args = ap.parse_args()
    if args.index_only and args.force:
        ap.error("--index-only 和 --force 不能同时使用")

    out_dir = os.path.join(args.site, "assets", "data", "ktv")
    os.makedirs(out_dir, exist_ok=True)

    print("[1/4] 版本号 …")
    version = get_json(MASTER + "/api/version")["dataVersion"]
    print("      dataVersion =", version)

    print("[2/4] master 表（musics / musicVocals / musicTags）…")
    musics = {m["id"]: m for m in get_json("%s/api/master/%s/musics" % (MASTER, version))}
    vocals = {v["id"]: v for v in get_json("%s/api/master/%s/musicVocals" % (MASTER, version))}
    vocals_by_bundle = {(v["musicId"], v["assetbundleName"]): v for v in vocals.values()
                        if v.get("assetbundleName")}
    tags_by_music = defaultdict(set)
    for tag in get_json("%s/api/master/%s/musicTags" % (MASTER, version)):
        if tag["musicTag"] != "all":
            tags_by_music[tag["musicId"]].add(tag["musicTag"])
    chars = {c["id"]: ("".join(n for n in (c.get("firstName"), c.get("givenName")) if n) or str(c["id"]))
             for c in get_json("%s/api/master/%s/gameCharacters" % (MASTER, version))}
    guests = {c["id"]: c["name"] for c in get_json("%s/api/master/%s/outsideCharacters" % (MASTER, version))}
    # 每首歌的「世界版」演唱记录
    sekai_by_music = {}
    for v in vocals.values():
        if v.get("musicVocalType") == "sekai":
            sekai_by_music.setdefault(v["musicId"], v)
    print("      musics=%d  vocals=%d  有世界版=%d" % (len(musics), len(vocals), len(sekai_by_music)))

    print("[3/4] 歌词索引 …")
    lyr_index = get_json(LYRICS + "/version.json")["songs"]
    ids = [int(k) for k in lyr_index.keys()]
    ids.sort()
    if args.ids:
        want = {int(x) for x in args.ids.split(",") if x.strip()}
        ids = [i for i in ids if i in want]
    if args.limit:
        ids = ids[: args.limit]
    print("      本次处理 %d 首" % len(ids))

    print("[4/4] 逐首下载歌词 …")
    songs = []
    skipped_no_lines = 0
    failed = 0

    def process(mid):
        dst = os.path.join(out_dir, "%d.json" % mid)
        lyr = None
        if os.path.exists(dst) and not args.force:
            try:
                with open(dst, encoding="utf-8") as f:
                    lyr = json.load(f)
            except (OSError, ValueError):
                if args.index_only:
                    raise
        download = lyr is None and not args.index_only
        if download:
            lyr = get_json("%s/%d.%s.json" % (LYRICS, mid, lyr_index[str(mid)]))

        lines = (lyr or {}).get("lines") or []
        legacy = not lines and bool((lyr or {}).get("lrc")) and not args.index_only
        if legacy:
            lines = legacy_lines(lyr)
        if not lines:
            return None

        m = musics[mid]
        vocal = vocals.get(lyr.get("vocalId"))
        if vocal and vocal["musicId"] != mid:
            vocal = None
        if not vocal:
            vocal = vocals_by_bundle.get((mid, lyr.get("assetbundle")))
        sekai = sekai_by_music.get(mid)
        changed = download
        if legacy:
            if not vocal:
                raise ValueError("旧格式歌词的 vocalId 无法反查")
            cast = get_cast(vocal, chars, guests)
            pids = [p["performerId"] for p in cast]
            # 旧格式只提供演唱名单。独唱可以直接标注，多人 VS 保留无分唱的正文。
            if len(pids) != 1 and vocal["musicVocalType"] != "sekai":
                pids = []
            if len(pids) > 1:
                lyr["performerSource"] = "sekai-ensemble-fallback"
            lyr.update(lines=lines, performers=cast, assetbundle=vocal["assetbundleName"],
                       timingSource="jp-master:lrc")
            for key in ("lrc", "translationLrc", "lineTimings", "wordLines", "rubyLines", "romajiLines"):
                lyr.pop(key, None)
            for line in lines:
                line["segments"] = [{"text": line["text"], "performerIds": pids}]
            changed = True

        # 统一成「世界版」：歌词若是 VS / another / april_fool 版，就换成 sekai 版
        already_sekai = lyr.get("performerSource") == "exmeaning-sekai"
        if not args.index_only and sekai and (not vocal or vocal["musicVocalType"] != "sekai"):
            if not already_sekai:
                perf = get_cast(sekai, chars, guests)
                if not perf:
                    raise ValueError("世界版没有角色名单")
                pids = [p["performerId"] for p in perf]
                lyr["performers"] = perf
                for line in lines:
                    line["segments"] = [{"text": line.get("text", ""), "performerIds": pids}]
                    line["performerIds"] = []
                lyr["performerSource"] = "sekai-ensemble-fallback"
            lyr["vocalId"] = sekai["id"]
            lyr["assetbundle"] = sekai["assetbundleName"]
            changed = True
            vocal = sekai

        # 保留已匹配的世界版或原始 VS 版，包括其演员和音频。
        vab = vocal.get("assetbundleName") if vocal else None
        if vocal and lyr.get("vocalId") != vocal["id"] and not args.index_only:
            lyr["vocalId"] = vocal["id"]
            changed = True
        if vab and lyr.get("assetbundle") != vab and not args.index_only:
            lyr["assetbundle"] = vab
            changed = True
        if not args.index_only:
            cast = [p["performerId"] for p in lyr.get("performers") or []]
            for line in lines:
                if not line.get("segments"):
                    pids = line.get("performerIds") or (cast if len(cast) == 1 else [])
                    line["segments"] = [{"text": line["text"], "performerIds": pids}]
                    changed = True
        starts = [x.get("start") for x in lines if isinstance(x.get("start"), (int, float))]
        first = min(starts) if starts else 0
        intro = min(max(0.0, first - 1.5), args.max_intro)
        jacket_ab = m.get("assetbundleName")

        source_vocal_type = vocal.get("musicVocalType") if vocal else ""
        # 现有页面用 original_song 同时显示和筛选两类 VS 音源。
        vocal_type = "original_song" if source_vocal_type == "virtual_singer" else source_vocal_type
        song = {
            "id": mid,
            "title": m.get("title") or "",
            "composer": m.get("composer") or "",
            "jacket": ("%s/startapp/music/jacket/%s/%s.png" % (ASSETS, jacket_ab, jacket_ab)) if jacket_ab else "",
            "audio": ("%s/ondemand/music/long/%s/%s.mp3" % (ASSETS, vab, vab)) if vab else "",
            "vocalType": vocal_type,
            "unit": primary_unit(tags_by_music[mid]),
            "introSkip": round(intro, 2),
            "lines": len(lines),
        }
        if source_vocal_type != vocal_type:
            song["sourceVocalType"] = source_vocal_type
        if vocal and vocal["musicVocalType"] == "sekai" and (
            lyr.get("performerSource") == "sekai-ensemble-fallback" or lyr.get("segFallback") is True
        ):
            song["segFallback"] = True
        if changed and not args.index_only:
            write_json(dst, lyr)
        return song

    def process_safely(mid):
        try:
            return mid, process(mid), None
        except (OSError, TypeError, ValueError, KeyError, RuntimeError) as exc:
            return mid, None, exc

    with ThreadPoolExecutor(max_workers=4 if HAVE_BROTLI else 1) as pool:
        for n, (mid, song, error) in enumerate(pool.map(process_safely, ids), 1):
            if error:
                print("      ! %s 失败：%s" % (mid, error))
                failed += 1
            elif song is None:
                skipped_no_lines += 1
            else:
                songs.append(song)
            if n % 25 == 0:
                print("      %d/%d …" % (n, len(ids)))

    if failed:
        sys.exit("有 %d 首处理失败。已保留成功文件，索引将在重跑成功后写入。" % failed)

    songs.sort(key=lambda s: s["id"])
    index = {
        "generatedAt": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "version": version,
        "count": len(songs),
        "songs": songs,
    }
    idx_path = os.path.join(args.site, "assets", "data", "ktv-index.json")
    write_json(idx_path, index)

    print("\n完成：%d 首收入索引（无歌词跳过 %d，失败 %d），索引 %.1f KB → %s"
          % (len(songs), skipped_no_lines, failed, os.path.getsize(idx_path) / 1024, idx_path))
    no_audio = [s["id"] for s in songs if not s["audio"]]
    if no_audio:
        print("注意：%d 首没找到音频（可能只有 vs 版本）：%s" % (len(no_audio), no_audio[:10]))


if __name__ == "__main__":
    main()
