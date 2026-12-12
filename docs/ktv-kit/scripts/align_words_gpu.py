#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""使用本机 GPU (RTX CUDA) + Meta MMS-300M CTC 强制对齐器，为缺少逐字时间戳的曲目生成 words[]。

原理：
1. 利用每首歌已有的精准句级起止时间 [line.start, line.end] 与原文/ruby 注音，
   将日文假名/注音汉字/英文单词转为罗马音 CTC 目标序列；
2. 用 ffmpeg 解码 MP3 为 16kHz 单声道波形，在 GPU 上做一次 MMS-300M CTC 前向推理得到帧级发射概率；
3. 对每一句在 [start - 0.25s, end + 0.25s] 窗口内跑精确 Viterbi 强制对齐，反推每个字/注音组/英文词的起止秒数；
4. 仅补写缺少 words[] 的曲目，绝不修改已有的 performers / segments / ruby / translation / start / end。

用法：
    python docs/ktv-kit/scripts/align_words_gpu.py --site huahua-handover-20261204 --benchmark 22,10
    python docs/ktv-kit/scripts/align_words_gpu.py --site huahua-handover-20261204 --ids 550
    python docs/ktv-kit/scripts/align_words_gpu.py --site huahua-handover-20261204
"""
import argparse
import json
import os
import re
import subprocess
import time
import urllib.request

import numpy as np

MODEL_ID = "MahmoudAshraf/mms-300m-1130-forced-aligner"
MODEL_FILES = (
    "config.json",
    "preprocessor_config.json",
    "tokenizer_config.json",
    "special_tokens_map.json",
    "vocab.json",
    "model.safetensors",
)
DEFAULT_MIRRORS = (
    "https://hf-mirror.com",
    "https://huggingface.co",
)
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
SR = 16000

# ---------- 完整平/片假名 → 罗马音映射表 ----------
KANA_DIGRAPHS = {
    "きゃ": "kya", "きゅ": "kyu", "きょ": "kyo",
    "しゃ": "sha", "しゅ": "shu", "しょ": "sho", "しぇ": "she",
    "ちゃ": "cha", "ちゅ": "chu", "ちょ": "cho", "ちぇ": "che",
    "にゃ": "nya", "にゅ": "nyu", "にょ": "nyo",
    "ひゃ": "hya", "ひゅ": "hyu", "ひょ": "hyo",
    "みゃ": "mya", "みゅ": "myu", "みょ": "myo",
    "りゃ": "rya", "りゅ": "ryu", "りょ": "ryo",
    "ぎゃ": "gya", "ぎゅ": "gyu", "ぎょ": "gyo",
    "じゃ": "ja",  "じゅ": "ju",  "じょ": "jo",  "じぇ": "je",
    "びゃ": "bya", "びゅ": "byu", "びょ": "byo",
    "ぴゃ": "pya", "ぴゅ": "pyu", "ぴょ": "pyo",
    "ふぁ": "fa",  "ふぃ": "fi",  "ふぇ": "fe",  "ふぉ": "fo", "ふゅ": "fyu",
    "てぃ": "ti",  "でぃ": "di",  "とぅ": "tu",  "どぅ": "du",
    "うぃ": "wi",  "うぇ": "we",  "うぉ": "wo",
    "ゔぁ": "va",  "ゔぃ": "vi",  "ゔぇ": "ve",  "ゔぉ": "vo", "ゔゅ": "vyu",
    "つぁ": "tsa", "つぃ": "tsi", "つぇ": "tse", "つぉ": "tso",
    "ちぃ": "chi", "すぃ": "si",  "ずぃ": "zi",
}

KANA_SINGLE = {
    "あ": "a", "い": "i", "う": "u", "え": "e", "お": "o",
    "か": "ka", "き": "ki", "く": "ku", "け": "ke", "こ": "ko",
    "さ": "sa", "し": "shi", "す": "su", "せ": "se", "そ": "so",
    "た": "ta", "ち": "chi", "つ": "tsu", "て": "te", "と": "to",
    "な": "na", "に": "ni", "ぬ": "nu", "ね": "ne", "の": "no",
    "は": "ha", "ひ": "hi", "ふ": "fu", "へ": "he", "ほ": "ho",
    "ま": "ma", "み": "mi", "む": "mu", "め": "me", "も": "mo",
    "や": "ya", "ゆ": "yu", "よ": "yo",
    "ら": "ra", "り": "ri", "る": "ru", "れ": "re", "ろ": "ro",
    "わ": "wa", "ゐ": "i",  "ゑ": "e",  "を": "o",  "ん": "n",
    "が": "ga", "ぎ": "gi", "ぐ": "gu", "げ": "ge", "ご": "go",
    "ざ": "za", "じ": "ji", "ず": "zu", "ぜ": "ze", "ぞ": "zo",
    "だ": "da", "ぢ": "ji", "づ": "zu", "デ": "de", "で": "de", "ど": "do",
    "ば": "ba", "び": "bi", "ぶ": "bu", "べ": "be", "ぼ": "bo",
    "ぱ": "pa", "ぴ": "pi", "ぷ": "pu", "ぺ": "pe", "ぽ": "po",
    "ゔ": "vu",
    "ぁ": "a", "ぃ": "i", "ぅ": "u", "ぇ": "e", "ぉ": "o",
    "ゃ": "ya", "ゅ": "yu", "ょ": "yo", "ゎ": "wa",
}


def kata_to_hira(s):
    out = []
    for ch in s:
        code = ord(ch)
        if 0x30A1 <= code <= 0x30F6:
            out.append(chr(code - 0x60))
        else:
            out.append(ch)
    return "".join(out)


def kana_to_romaji(s):
    h = kata_to_hira(s)
    res = []
    i = 0
    n = len(h)
    last_vowel = "a"
    while i < n:
        if i + 1 < n and h[i:i + 2] in KANA_DIGRAPHS:
            rom = KANA_DIGRAPHS[h[i:i + 2]]
            res.append(rom)
            last_vowel = rom[-1]
            i += 2
            continue
        ch = h[i]
        if ch == "っ":
            # 促音取下一个辅音
            nxt = ""
            if i + 2 < n and h[i + 1:i + 3] in KANA_DIGRAPHS:
                nxt = KANA_DIGRAPHS[h[i + 1:i + 3]]
            elif i + 1 < n and h[i + 1] in KANA_SINGLE:
                nxt = KANA_SINGLE[h[i + 1]]
            if nxt:
                res.append(nxt[0])
            i += 1
            continue
        if ch == "ー":
            res.append(last_vowel)
            i += 1
            continue
        if ch in KANA_SINGLE:
            rom = KANA_SINGLE[ch]
            res.append(rom)
            if rom[-1] in "aeiou":
                last_vowel = rom[-1]
            i += 1
            continue
        if ch.isascii() and ch.isalpha():
            res.append(ch.lower())
        i += 1
    return "".join(res)


# J-Pop/PJSK 常见英文词近似日语发音映射（避免英文静音字母如 yeah 的 h、night 的 gh 拖偏 CTC 帧）
EN_PHONETIC = {
    "yeah": "yea", "yea": "yea", "oh": "o", "ooh": "u", "ah": "a", "uh": "a",
    "hey": "hei", "hello": "haro", "ok": "okei", "okay": "okei",
    "night": "naito", "right": "raito", "light": "raito", "bright": "buraito",
    "high": "hai", "fight": "faito", "might": "maito", "sight": "saito",
    "shake": "sheiku", "dance": "dansu", "here": "hia", "there": "zea", "where": "wea",
    "love": "rabu", "you": "yu", "your": "yoa", "youre": "yoa", "the": "za",
    "to": "tu", "too": "tu", "two": "tu", "all": "oru", "one": "wan",
    "my": "mai", "by": "bai", "bye": "bai", "fly": "furai", "sky": "sukai",
    "cry": "kurai", "try": "torai", "why": "wai", "eye": "ai", "eyes": "aizu",
    "time": "taimu", "shine": "shain", "smile": "sumairu", "line": "rain",
    "fire": "faia", "world": "warudo", "dream": "dorimu", "star": "suta",
    "say": "sei", "way": "wei", "day": "dei", "stay": "sutei", "play": "purei",
    "away": "awei", "today": "tudei", "baby": "beibi", "maybe": "meibi",
    "crazy": "kureiji", "funky": "fanki", "happy": "hapi", "lucky": "raki",
    "ready": "redi", "steady": "sutedi", "party": "pati", "hurry": "hari",
    "everybody": "eburibadi", "together": "tugeza", "forever": "foeba",
    "never": "neba", "ever": "eba", "over": "oba", "more": "moa",
    "heart": "hato", "start": "sutato", "music": "myujiku", "magic": "majiku",
    "alright": "oraito", "tonight": "tunaito", "without": "wizauto", "about": "abauto",
    "down": "daun", "now": "nau", "how": "hau", "out": "auto", "sound": "saundo",
    "know": "no", "show": "sho", "glow": "guro", "slow": "suro", "flow": "furo",
    "go": "go", "so": "so", "no": "no", "we": "wi", "be": "bi", "me": "mi", "see": "si",
    "free": "furi", "sweet": "suwito", "feel": "firu", "real": "riaru", "keep": "kipu",
    "jump": "janpu", "step": "sutepu", "stop": "sutopu", "drop": "doropu",
    "make": "meiku", "take": "teiku", "wake": "weiku", "break": "bureiku", "fake": "feiku",
}


def en_to_phonetic(word):
    w = re.sub(r"[^a-z]", "", word.lower())
    if not w:
        return ""
    if w in EN_PHONETIC:
        return EN_PHONETIC[w]
    # 常见静音字母简化（如 gh / 词尾静音 e / 词尾 h）
    w = re.sub(r"gh", "", w)
    w = re.sub(r"ph", "f", w)
    w = re.sub(r"ck", "k", w)
    w = re.sub(r"ee", "i", w)
    w = re.sub(r"oo", "u", w)
    if len(w) > 2 and w.endswith("e"):
        w = w[:-1]
    if len(w) > 2 and w.endswith("h") and not w.endswith(("sh", "ch")):
        w = w[:-1]
    return w


def tokenize_line(line):
    """把一行歌词拆分为原子对齐单元：[(from, to, romaji_str), ...]"""
    text = line.get("text") or ""
    rubies = sorted(line.get("ruby") or [], key=lambda r: r.get("from", 0))
    ruby_at = {}
    for r in rubies:
        fr, to = r.get("from"), r.get("to")
        if isinstance(fr, int) and isinstance(to, int) and 0 <= fr < to <= len(text):
            ruby_at.setdefault(fr, r)

    units = []
    i = 0
    n = len(text)
    last_vowel = "a"
    while i < n:
        if i in ruby_at:
            r = ruby_at[i]
            rom = kana_to_romaji(r.get("reading") or "")
            if rom:
                for ch in reversed(rom):
                    if ch in "aeiou":
                        last_vowel = ch
                        break
            units.append((r["from"], r["to"], rom))
            i = r["to"]
            continue

        ch = text[i]
        # 英文词
        if ch.isascii() and (ch.isalpha() or ch.isdigit()):
            j = i + 1
            while j < n and text[j].isascii() and (text[j].isalpha() or text[j].isdigit() or text[j] in "'’-"):
                j += 1
            word = en_to_phonetic(text[i:j])
            units.append((i, j, word))
            i = j
            continue

        # 假名（优先双假名拗音）
        h2 = kata_to_hira(text[i:i + 2]) if i + 1 < n else ""
        if len(h2) == 2 and h2 in KANA_DIGRAPHS:
            rom = KANA_DIGRAPHS[h2]
            last_vowel = rom[-1]
            units.append((i, i + 2, rom))
            i += 2
            continue

        h1 = kata_to_hira(ch)
        if h1 == "っ":
            # 促音：给个短辅音提示
            nxt = ""
            if i + 2 < n and kata_to_hira(text[i + 1:i + 3]) in KANA_DIGRAPHS:
                nxt = KANA_DIGRAPHS[kata_to_hira(text[i + 1:i + 3])]
            elif i + 1 < n and kata_to_hira(text[i + 1]) in KANA_SINGLE:
                nxt = KANA_SINGLE[kata_to_hira(text[i + 1])]
            units.append((i, i + 1, nxt[0] if nxt else ""))
            i += 1
            continue
        if h1 == "ー":
            units.append((i, i + 1, last_vowel))
            i += 1
            continue
        if h1 in KANA_SINGLE:
            rom = KANA_SINGLE[h1]
            if rom[-1] in "aeiou":
                last_vowel = rom[-1]
            units.append((i, i + 1, rom))
            i += 1
            continue

        # 罕见无注音汉字：保留位置，用空 romaji 后续按邻近插值
        if 0x4E00 <= ord(ch) <= 0x9FFF:
            units.append((i, i + 1, ""))
            i += 1
            continue

        # 空白 / 标点跳过
        i += 1

    return units


def fetch_audio_pcm16k(url, cache_dir=None, mid=None):
    mp3_path = None
    if cache_dir and mid is not None:
        os.makedirs(cache_dir, exist_ok=True)
        mp3_path = os.path.join(cache_dir, f"{mid}.mp3")
    if mp3_path and os.path.exists(mp3_path) and os.path.getsize(mp3_path) > 10000:
        src = mp3_path
        input_bytes = None
    else:
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        raw = None
        for attempt in range(4):
            try:
                with urllib.request.urlopen(req, timeout=45) as r:
                    raw = r.read()
                break
            except Exception:
                if attempt == 3:
                    raise
                time.sleep(0.8 * (attempt + 1))
        if mp3_path:
            with open(mp3_path, "wb") as f:
                f.write(raw)
            src = mp3_path
            input_bytes = None
        else:
            src = "pipe:0"
            input_bytes = raw

    cmd = ["ffmpeg", "-v", "error", "-i", src, "-ac", "1", "-ar", str(SR), "-f", "f32le", "pipe:1"]
    proc = subprocess.run(cmd, input=input_bytes, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
    return np.frombuffer(proc.stdout, dtype=np.float32).copy()


def ctc_viterbi_align(log_probs, token_ids, blank_id):
    """经典精确 CTC Viterbi 强制对齐。
    log_probs: np.ndarray (T, V)
    token_ids: list[int] 长度 L (L >= 1)
    返回每个 token k in [0..L-1] 的帧区间 (f_start, f_end)（闭开或闭区间）。
    """
    T = log_probs.shape[0]
    L = len(token_ids)
    S = 2 * L + 1
    if T < L or L == 0:
        return None

    # 扩展状态序列：[blank, t0, blank, t1, ..., t_{L-1}, blank]
    ext = np.full(S, blank_id, dtype=np.int64)
    ext[1::2] = token_ids

    # 哪些状态允许从 s-2 跳过 blank 转移
    can_skip = np.zeros(S, dtype=bool)
    for s in range(3, S, 2):
        if ext[s] != ext[s - 2]:
            can_skip[s] = True

    NEG_INF = -1e30
    dp = np.full((T, S), NEG_INF, dtype=np.float64)
    bp = np.zeros((T, S), dtype=np.int32)

    dp[0, 0] = log_probs[0, blank_id]
    dp[0, 1] = log_probs[0, ext[1]]

    emit = log_probs[:, ext]  # (T, S)
    idx_all = np.arange(S, dtype=np.int32)

    for t in range(1, T):
        prev = dp[t - 1]
        best_val = prev.copy()
        best_src = idx_all.copy()

        # 来自 s - 1
        cand1 = prev[:-1]
        better1 = cand1 > best_val[1:]
        best_val[1:] = np.where(better1, cand1, best_val[1:])
        best_src[1:] = np.where(better1, idx_all[:-1], best_src[1:])

        # 来自 s - 2（跳过 blank）
        cand2 = np.where(can_skip[2:], prev[:-2], NEG_INF)
        better2 = cand2 > best_val[2:]
        best_val[2:] = np.where(better2, cand2, best_val[2:])
        best_src[2:] = np.where(better2, idx_all[:-2], best_src[2:])

        dp[t] = best_val + emit[t]
        bp[t] = best_src

    end_state = S - 1 if dp[T - 1, S - 1] >= dp[T - 1, S - 2] else S - 2
    if dp[T - 1, end_state] <= NEG_INF / 2:
        return None

    path = np.empty(T, dtype=np.int32)
    cur = end_state
    for t in range(T - 1, -1, -1):
        path[t] = cur
        cur = bp[t, cur]

    spans = []
    for k in range(L):
        st = 2 * k + 1
        frames = np.where(path == st)[0]
        if len(frames) == 0:
            spans.append(None)
        else:
            spans.append((int(frames[0]), int(frames[-1]) + 1))
    return spans


def compute_song_emissions(model, waveform, device, chunk_sec=30.0):
    """分 30 秒块在 GPU/CPU 上计算整首歌的 CTC log_softmax，省显存且无 OOM。"""
    import torch
    n_samples = len(waveform)
    chunk_samples = int(chunk_sec * SR)
    all_lp = []
    with torch.inference_mode():
        for off in range(0, n_samples, chunk_samples):
            seg = waveform[off:off + chunk_samples]
            if len(seg) < 400:
                continue
            x = torch.from_numpy(seg).unsqueeze(0).to(device=device, dtype=torch.float16 if device.type == "cuda" else torch.float32)
            logits = model(x).logits[0].float()
            lp = torch.log_softmax(logits, dim=-1).cpu().numpy()
            all_lp.append(lp)
    emissions = np.concatenate(all_lp, axis=0)
    frame_sec = (n_samples / SR) / emissions.shape[0]
    return emissions, frame_sec


def align_song_lines(lines, emissions, frame_sec, vocab, blank_id):
    """对一首歌的全部歌词行做窗口约束 Viterbi 对齐，返回每行的 words[] 列表。"""
    T_total = emissions.shape[0]
    results = []
    aligned_cnt = 0

    for line in lines:
        units = tokenize_line(line)
        if not units:
            results.append(None)
            continue

        start_t = float(line.get("start") or 0.0)
        end_t = float(line.get("end") or (start_t + 2.5))
        if end_t <= start_t + 0.05:
            end_t = start_t + 0.5

        # 为窗口留轻微余量（防句首/句尾略微提前或拖长）
        pad_pre = 0.20
        pad_post = 0.25
        win_start = max(0.0, start_t - pad_pre)
        win_end = min(T_total * frame_sec, end_t + pad_post)
        f0 = max(0, int(win_start / frame_sec))
        f1 = min(T_total, int(np.ceil(win_end / frame_sec)))

        # 构造 CTC 字符序列并记录每个字符所属的 unit 下标
        token_ids = []
        char_to_unit = []
        for u_idx, (_, _, rom) in enumerate(units):
            for ch in rom:
                tid = vocab.get(ch)
                if tid is not None and tid != blank_id:
                    token_ids.append(tid)
                    char_to_unit.append(u_idx)

        spans = None
        if token_ids and (f1 - f0) >= len(token_ids) + 2:
            spans = ctc_viterbi_align(emissions[f0:f1], token_ids, blank_id)

        if not spans:
            results.append(None)
            continue

        # 汇总每个 unit 的 [f_start, f_end]
        u_times = [None] * len(units)
        for c_idx, sp in enumerate(spans):
            if sp is None:
                continue
            u_idx = char_to_unit[c_idx]
            s_t = (f0 + sp[0]) * frame_sec
            e_t = (f0 + sp[1]) * frame_sec
            if u_times[u_idx] is None:
                u_times[u_idx] = [s_t, e_t]
            else:
                u_times[u_idx][0] = min(u_times[u_idx][0], s_t)
                u_times[u_idx][1] = max(u_times[u_idx][1], e_t)

        # 插值填补空 romaji 单元（如罕见无注音汉字或纯促音）
        for i in range(len(u_times)):
            if u_times[i] is None:
                prev_e = next((u_times[j][1] for j in range(i - 1, -1, -1) if u_times[j]), start_t)
                next_s = next((u_times[j][0] for j in range(i + 1, len(u_times)) if u_times[j]), end_t)
                if next_s < prev_e:
                    next_s = prev_e + 0.05
                u_times[i] = [prev_e, next_s]

        # 单调性整理 + 限制在合理窗口内，并让相邻字过渡连贯（避免出现微秒级零宽）
        words = []
        cursor_t = start_t
        for i, ((fr, to, _), (s_t, e_t)) in enumerate(zip(units, u_times)):
            s_t = max(cursor_t, min(end_t, s_t))
            e_t = max(s_t + 0.03, min(end_t + 0.25, e_t))
            words.append({
                "from": fr,
                "to": to,
                "start": round(s_t, 3),
                "end": round(e_t, 3),
            })
            cursor_t = s_t

        # 确保相邻词不倒挂，并修复 CTC 偶发把连续多个重复词挤在同一帧上的坍缩
        for i in range(len(words) - 1):
            if words[i]["end"] > words[i + 1]["start"] + 0.08:
                words[i]["end"] = words[i + 1]["start"]
            if words[i]["end"] < words[i]["start"]:
                words[i]["end"] = words[i]["start"]

        # 坍缩平滑：若某句中超过一半的词被挤进 <0.04s 零宽区间（典型如重鼓点下连续 4 个 yeah），
        # 在该坍缩簇与其紧邻过长词的联合时间区间内按音节长度均匀展开
        line_dur = max(0.25, end_t - start_t)
        collapsed = sum(1 for w in words if (w["end"] - w["start"]) <= 0.045)
        max_single = max((w["end"] - w["start"]) for w in words) if words else 0
        if len(words) >= 3 and (collapsed >= max(2, len(words) * 0.45) or (max_single > line_dur * 0.72 and collapsed >= 1)):
            weights = [max(1, len(u[2]) or (u[1] - u[0])) for u in units]
            total_w = float(sum(weights))
            acc = 0.0
            for idx_w, (w, wt) in enumerate(zip(words, weights)):
                w["start"] = round(start_t + line_dur * (acc / total_w), 3)
                acc += wt
                w["end"] = round(start_t + line_dur * (acc / total_w), 3)

        results.append(words)
        aligned_cnt += 1

    # 统一做整曲级后处理：修复重复喊麦/无空格断层坍缩，并将句尾 word.end 截齐避免侵占下一句
    for idx_l, (line, words) in enumerate(zip(lines, results)):
        if not words:
            continue
        nxt_start = float(lines[idx_l + 1]["start"]) if idx_l + 1 < len(lines) and lines[idx_l + 1].get("start") is not None else None
        sanitize_line_words(line, words, nxt_start)

    return results, aligned_cnt


def _norm_tok(s):
    return re.sub(r"[^a-z0-9\u3040-\u30ff\u4e00-\u9fff]+", "", (s or "").lower())


def _is_repeated_chant(text, words):
    """判断该行是否以重复节奏喊词为主（如 yeah yeah yeah yeah / funky funky funky night / だから×4）。"""
    chunks = [_norm_tok(c) for c in re.split(r"[\s\u3000、，,()（）!！?？]+", text) if _norm_tok(c)]
    total_chars = sum(len(c) for c in chunks)
    if len(chunks) >= 3 and total_chars > 0:
        for tok in set(chunks):
            cnt = chunks.count(tok)
            if cnt >= 3 and (cnt * len(tok)) / total_chars >= 0.55:
                return True
    toks = [_norm_tok(text[w["from"]:w["to"]]) for w in words]
    toks = [t for t in toks if t]
    total_t = sum(len(t) for t in toks)
    if len(toks) >= 4 and total_t > 0:
        for tok in set(toks):
            cnt = toks.count(tok)
            if cnt >= 3 and (cnt * len(tok)) / total_t >= 0.55:
                return True
    return False


def sanitize_line_words(line, words, next_start=None):
    """清洗 CTC Viterbi 偶发的双峰钉死（句首/句尾各自扎堆导致中间莫名空洞）与越界拖尾。"""
    if not words or len(words) < 2:
        return None
    text = line.get("text") or ""
    start_t = float(line.get("start") or words[0]["start"])
    end_t = float(line.get("end") or words[-1]["end"])
    eff_end = min(end_t, next_start) if (next_start is not None and next_start > start_t + 0.15) else end_t
    dur = max(0.15, eff_end - start_t)

    gaps = [words[i + 1]["start"] - words[i]["end"] for i in range(len(words) - 1)]
    steps = [words[i + 1]["start"] - words[i]["start"] for i in range(len(words) - 1)]
    max_gap = max(gaps)
    gi = gaps.index(max_gap)
    between = text[words[gi]["to"]:words[gi + 1]["from"]]

    reason = None
    # 1. 重复节奏喊词（如 yeah yeah yeah yeah / funky funky funky night）若出现大断层或极度不均，按均匀节拍展开
    if _is_repeated_chant(text, words) and dur <= 6.0:
        min_step = max(0.01, min(steps))
        max_step = max(steps)
        if max_gap > max(0.45, dur * 0.36) or (len(words) >= 4 and max_gap > 0.05 and max_step / min_step > 4.2):
            reason = f"chant(maxG={max_gap:.2f},ratio={max_step/min_step:.1f})"

    # 2. 连续无空格词内出现不可能的巨大空洞（CTC 将末字钉在句尾杂音上）
    if not reason and between == "" and dur <= 4.5 and max_gap > max(0.80, dur * 0.44):
        reason = f"intraword_hole(maxG={max_gap:.2f}/{dur:.2f})"

    # 3. 极短句（<=2.5s）内部空洞超过 72%
    if not reason and dur <= 2.5 and max_gap > dur * 0.72:
        reason = f"short_hole(maxG={max_gap:.2f}/{dur:.2f})"

    if reason:
        weights = [max(1, w["to"] - w["from"]) for w in words]
        total_w = float(sum(weights))
        acc = 0.0
        for w, wt in zip(words, weights):
            w["start"] = round(start_t + dur * (acc / total_w), 3)
            acc += wt
            w["end"] = round(start_t + dur * (acc / total_w), 3)
        return reason

    # 4. 句尾拖尾截齐：不允许 word.end 越过下一句 start，防止切句时扫色没走完显慢
    changed = False
    if next_start is not None and next_start > start_t + 0.15:
        cap = round(next_start - 0.01 if (next_start - end_t) < 0.25 else min(next_start - 0.01, end_t + 0.10), 3)
        for w in words:
            if w["end"] > cap + 1e-6 and cap > w["start"] + 0.02:
                w["end"] = cap
                changed = True
    return "clamp_tail" if changed else None


def sanitize_existing_ctc(site):
    ktv_dir = os.path.join(site, "assets", "data", "ktv")
    files = sorted(f for f in os.listdir(ktv_dir) if f.endswith(".json"))
    touched_files = 0
    stats = {"chant": 0, "intraword_hole": 0, "short_hole": 0, "clamp_tail": 0}
    repaired_log = []
    for fn in files:
        p = os.path.join(ktv_dir, fn)
        j = json.load(open(p, encoding="utf-8"))
        if j.get("wordSource") != "mms-300m-ctc":
            continue
        lines = j.get("lines") or []
        dirty = False
        for i, ln in enumerate(lines):
            ws = ln.get("words")
            if not ws:
                continue
            nxt_s = float(lines[i + 1]["start"]) if i + 1 < len(lines) and lines[i + 1].get("start") is not None else None
            reason = sanitize_line_words(ln, ws, nxt_s)
            if reason:
                dirty = True
                k = reason.split("(")[0]
                stats[k] = stats.get(k, 0) + 1
                if k != "clamp_tail":
                    repaired_log.append((j.get("musicId"), i, reason, (ln.get("text") or "")[:32]))
        if dirty:
            with open(p, "w", encoding="utf-8") as f:
                json.dump(j, f, ensure_ascii=False, separators=(",", ":"))
            touched_files += 1
    print(f"清洗完成：更新 {touched_files} 首 CTC 曲目，统计={stats}")
    for row in repaired_log:
        print("  ", row)


def ensure_model_files(local_dir, mirror=None):
    """确保本地缓存目录已有 MMS-300M 的全部 6 个权重/词表文件；缺失时直连镜像流式下载（规避 hf-hub 1.x 卡死）。"""
    os.makedirs(local_dir, exist_ok=True)
    missing = [fn for fn in MODEL_FILES if not os.path.exists(os.path.join(local_dir, fn)) or os.path.getsize(os.path.join(local_dir, fn)) == 0]
    if not missing:
        return local_dir

    mirrors = [mirror.rstrip("/")] if mirror else list(DEFAULT_MIRRORS)
    print(f"首次使用，正在下载对齐模型 {MODEL_ID}（约 1.26 GB）至 {local_dir} …", flush=True)
    for fn in missing:
        dst = os.path.join(local_dir, fn)
        part = dst + ".part"
        ok = False
        last_err = None
        for base in mirrors:
            url = f"{base}/{MODEL_ID}/resolve/main/{fn}"
            try:
                req = urllib.request.Request(url, headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=60) as resp:
                    total = int(resp.headers.get("Content-Length") or 0)
                    got = 0
                    last_mb = -1
                    with open(part, "wb") as f:
                        while True:
                            buf = resp.read(1024 * 1024)
                            if not buf:
                                break
                            f.write(buf)
                            got += len(buf)
                            mb = got // (50 * 1024 * 1024)
                            if total > 10 * 1024 * 1024 and mb != last_mb:
                                last_mb = mb
                                print(f"  下载 {fn}: {got / 1048576:.1f} / {total / 1048576:.1f} MB ({base})", flush=True)
                os.replace(part, dst)
                print(f"  ✓ {fn} ({os.path.getsize(dst) / 1048576:.2f} MB)", flush=True)
                ok = True
                break
            except Exception as exc:
                last_err = exc
                if os.path.exists(part):
                    try:
                        os.remove(part)
                    except OSError:
                        pass
        if not ok:
            raise RuntimeError(f"下载 {fn} 失败（最后错误：{last_err}）。可手动从 https://hf-mirror.com/{MODEL_ID} 下载这 6 个文件放入 {local_dir}")
    return local_dir


def load_model(model_dir=None, mirror=None):
    import torch
    from transformers import AutoModelForCTC, AutoTokenizer

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    local_dir = os.path.expanduser(model_dir or os.path.join("~", ".cache", "mms-300m-1130-forced-aligner"))
    src = ensure_model_files(local_dir, mirror=mirror)
    if device.type == "cuda":
        print(f"加载对齐模型 {src} (GPU: {torch.cuda.get_device_name(0)}, FP16) …", flush=True)
    else:
        print(f"加载对齐模型 {src} (CPU 模式，单曲约 6~15 秒，可正常使用) …", flush=True)
    tokenizer = AutoTokenizer.from_pretrained(src, local_files_only=True)
    model = AutoModelForCTC.from_pretrained(src, local_files_only=True)
    if device.type == "cuda":
        model = model.half()
    model.to(device).eval()
    vocab = tokenizer.get_vocab()
    blank_id = model.config.pad_token_id if model.config.pad_token_id is not None else 0
    print(f"模型就绪！vocab={len(vocab)}, blank_id={blank_id}", flush=True)
    return model, tokenizer, vocab, blank_id, device


def benchmark(ids, site, model, vocab, blank_id, device):
    idx_path = os.path.join(site, "assets", "data", "ktv-index.json")
    songs = {s["id"]: s for s in json.load(open(idx_path, encoding="utf-8"))["songs"]}
    for mid in ids:
        s = songs[mid]
        j = json.load(open(os.path.join(site, "assets", "data", "ktv", f"{mid}.json"), encoding="utf-8"))
        t0 = time.time()
        wav = fetch_audio_pcm16k(s["audio"])
        em, fsec = compute_song_emissions(model, wav, device)
        preds, ok = align_song_lines(j["lines"], em, fsec, vocab, blank_id)
        dt = time.time() - t0

        errs = []
        for ln, pw in zip(j["lines"], preds):
            gt = ln.get("words") or []
            if not gt or not pw:
                continue
            gt_by_from = {w["from"]: w["start"] for w in gt}
            for w in pw:
                if w["from"] in gt_by_from:
                    errs.append(abs(w["start"] - gt_by_from[w["from"]]) * 1000.0)
        if errs:
            errs.sort()
            med = errs[len(errs) // 2]
            p90 = errs[int(len(errs) * 0.9)]
            mean = sum(errs) / len(errs)
            print(f"[BENCH id={mid} {s['title']}] {dt:.2f}s  lines={ok}/{len(j['lines'])}  "
                  f"matched_chars={len(errs)}  median_err={med:.1f}ms  mean={mean:.1f}ms  p90={p90:.1f}ms", flush=True)
        else:
            print(f"[BENCH id={mid} {s['title']}] {dt:.2f}s  lines={ok}/{len(j['lines'])} (no ground-truth words)", flush=True)
            for i in [0, 3, 22, 23, 31]:
                if i < len(j["lines"]) and preds[i]:
                    print(f"  line[{i}] {j['lines'][i]['start']}->{j['lines'][i]['end']} {j['lines'][i]['text']}")
                    print(f"    words: {preds[i][:6]}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default="huahua-handover-20261204")
    ap.add_argument("--benchmark", default="", help="逗号分隔的曲目 ID，只跑评测不写盘")
    ap.add_argument("--ids", default="", help="只处理指定 ID（逗号分隔）")
    ap.add_argument("--force", action="store_true", help="强制重算已有 words[] 的曲目")
    ap.add_argument("--sanitize-only", action="store_true", help="仅对已有 mms-300m-ctc 曲目执行断层/拖尾清洗（不加载模型）")
    ap.add_argument("--model-dir", default="", help="本地模型缓存目录（默认 ~/.cache/mms-300m-1130-forced-aligner）")
    ap.add_argument("--mirror", default="", help="可选模型下载镜像源（默认先尝试 https://hf-mirror.com 再回退官方源）")
    args = ap.parse_args()

    if args.sanitize_only:
        sanitize_existing_ctc(args.site)
        return

    model, _, vocab, blank_id, device = load_model(model_dir=args.model_dir or None, mirror=args.mirror or None)

    if args.benchmark:
        b_ids = [int(x) for x in args.benchmark.split(",") if x.strip()]
        benchmark(b_ids, args.site, model, vocab, blank_id, device)
        return

    idx_path = os.path.join(args.site, "assets", "data", "ktv-index.json")
    songs = json.load(open(idx_path, encoding="utf-8"))["songs"]
    want = {int(x) for x in args.ids.split(",") if x.strip()} if args.ids else None

    targets = []
    for s in songs:
        mid = s["id"]
        if want and mid not in want:
            continue
        p = os.path.join(args.site, "assets", "data", "ktv", f"{mid}.json")
        j = json.load(open(p, encoding="utf-8"))
        has_w = any(ln.get("words") for ln in (j.get("lines") or []))
        if has_w and not args.force:
            continue
        targets.append((mid, s, p))

    print(f"待对齐曲目：{len(targets)} 首 …", flush=True)
    t_all = time.time()
    done_songs = 0
    done_lines = 0
    failed = []

    for n, (mid, s, p) in enumerate(targets, 1):
        try:
            t0 = time.time()
            j = json.load(open(p, encoding="utf-8"))
            wav = fetch_audio_pcm16k(s["audio"])
            em, fsec = compute_song_emissions(model, wav, device)
            preds, ok = align_song_lines(j["lines"], em, fsec, vocab, blank_id)
            if ok > 0:
                for ln, pw in zip(j["lines"], preds):
                    if pw:
                        ln["words"] = pw
                j["wordSource"] = "mms-300m-ctc"
                with open(p, "w", encoding="utf-8") as f:
                    json.dump(j, f, ensure_ascii=False, separators=(",", ":"))
                done_songs += 1
                done_lines += ok
            dt = time.time() - t0
            if n <= 5 or n % 10 == 0 or n == len(targets):
                print(f"  [{n:3d}/{len(targets)}] id={mid:<4d} {ok:2d}/{len(j['lines']):2d} 行  {dt:.2f}s  {s['title']}", flush=True)
        except Exception as exc:
            print(f"  ! id={mid} 失败：{exc}", flush=True)
            failed.append(mid)

    print(f"\n全部完成！成功 {done_songs}/{len(targets)} 首（{done_lines} 行逐字轴），"
          f"失败 {len(failed)} 首 {failed}，耗时 {time.time() - t_all:.1f}s。", flush=True)


if __name__ == "__main__":
    main()
