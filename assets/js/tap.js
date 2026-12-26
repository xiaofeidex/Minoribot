/* ==========================================================================
   花花Bot · 戳戳角色（4K 点击街机，纯原生 JS）
   玩法参考开源项目 EatKano（MIT），支持 26 位站内头像切换、三种模式、
   世界跳跳角色语音（sekai-hop/audio/chara）、凤笑梦 Wonderhoy 外链音效与本地最高分。
   ========================================================================== */
(function () {
  "use strict";

  var STORE_BEST = "hh-tap-best-v1";
  var STORE_CFG = "hh-tap-cfg-v1";
  var NORMAL_SECONDS = 20;
  var VISIBLE_ROWS = 5;
  var COLS = 4;
  var WONDERHOY_TAP_URL = "https://wonderhoyemu.github.io/EatKano/static/music/tap.mp3";

  var CHARS = [
    { slug: "minori",  name: "实乃里", color: "#ffccaa" },
    { slug: "haruka",  name: "遥",     color: "#99ccff" },
    { slug: "airi",    name: "爱莉",   color: "#ffaacc" },
    { slug: "shizuku", name: "雫",     color: "#99eecc" },
    { slug: "ichika",  name: "一歌",   color: "#33aaee" },
    { slug: "saki",    name: "咲希",   color: "#ee6666" },
    { slug: "honami",  name: "穂波",   color: "#ee6644" },
    { slug: "shiho",   name: "志歩",   color: "#99dd22" },
    { slug: "kohane",  name: "心羽",   color: "#ff6699" },
    { slug: "an",      name: "杏",     color: "#00bbdd" },
    { slug: "akito",   name: "彰人",   color: "#ff7722" },
    { slug: "toya",    name: "冬弥",   color: "#0077dd" },
    { slug: "tsukasa", name: "司",     color: "#ffbb00" },
    { slug: "emu",     name: "笑梦",   color: "#ff66bb" },
    { slug: "nene",    name: "宁宁",   color: "#33dd99" },
    { slug: "rui",     name: "类",     color: "#bb88ee" },
    { slug: "kanade",  name: "奏",     color: "#bb6688" },
    { slug: "mafuyu",  name: "真冬",   color: "#8888cc" },
    { slug: "ena",     name: "绘名",   color: "#ccaa88" },
    { slug: "mizuki",  name: "瑞希",   color: "#ddaacc" },
    { slug: "miku",    name: "初音",   color: "#33ccbb" },
    { slug: "rin",     name: "铃",     color: "#ffcc11" },
    { slug: "len",     name: "连",     color: "#ffee11" },
    { slug: "luka",    name: "巡音",   color: "#ffbbcc" },
    { slug: "meiko",   name: "MEIKO",  color: "#dd4444" },
    { slug: "kaito",   name: "KAITO",  color: "#3366cc" }
  ];

  // 世界跳跳（sekai-hop/audio/chara/）中实际存在的角色语音文件映射
  var VOICE_FILES = {
    minori:  "sekai-hop/audio/chara/minori_1.mp3",
    haruka:  "sekai-hop/audio/chara/haruka_1.mp3",
    airi:    "sekai-hop/audio/chara/airi_1.mp3",
    shizuku: "sekai-hop/audio/chara/shizuku_1.mp3",
    ichika:  "sekai-hop/audio/chara/ichika_1.mp3",
    saki:    "sekai-hop/audio/chara/saki_1.mp3",
    honami:  "sekai-hop/audio/chara/honami_1.mp3",
    shiho:   "sekai-hop/audio/chara/shiho_1.mp3",
    kohane:  "sekai-hop/audio/chara/kohane_1.mp3",
    an:      "sekai-hop/audio/chara/an_1.mp3",
    akito:   "sekai-hop/audio/chara/akito_1.mp3",
    toya:    "sekai-hop/audio/chara/toya_1.mp3",
    tsukasa: "sekai-hop/audio/chara/tsukasa_1.mp3",
    emu:     "sekai-hop/audio/chara/emu_1.mp3",
    nene:    "sekai-hop/audio/chara/nene_1.mp3",
    rui:     "sekai-hop/audio/chara/rui_1.mp3",
    kanade:  "sekai-hop/audio/chara/kanade_1.mp3",
    mafuyu:  "sekai-hop/audio/chara/mafuyu_1.mp3",
    ena:     "sekai-hop/audio/chara/ena_1.mp3",
    mizuki:  "sekai-hop/audio/chara/mizuki_1.mp3",
    miku:    "sekai-hop/audio/chara/miku_mmj_1.mp3"
  };

  var SFX_MODES = { synth: true, voice: true, wonderhoy: true, off: true };

  var MODES = {
    normal:   { label: "限时 20s", desc: "20 秒内尽可能多点最底部一行的目标格，点错立即结束。" },
    endless:  { label: "无尽",     desc: "没有时间限制，看看能连续戳中多少个；点错立即结束。" },
    practice: { label: "练习",     desc: "点错不会结束，只会闪红提示，适合熟悉键位和热身。" }
  };

  function avatarSrc(slug) {
    return "assets/img/avatars/" + slug + ".png";
  }

  function findChar(slug) {
    for (var i = 0; i < CHARS.length; i++) {
      if (CHARS[i].slug === slug) return CHARS[i];
    }
    return CHARS[0];
  }

  function loadJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}
  }

  var defaultCfg = {
    char: "minori",
    mode: "normal",
    keys: ["d", "f", "j", "k"],
    sfxMode: "synth"
  };

  var savedCfg = loadJSON(STORE_CFG, {});
  var cfg = Object.assign({}, defaultCfg, savedCfg);
  if (!Array.isArray(cfg.keys) || cfg.keys.length !== COLS) {
    cfg.keys = defaultCfg.keys.slice();
  }
  if (!MODES[cfg.mode]) cfg.mode = "normal";
  // 兼容旧配置中的 boolean sound 字段
  if (!savedCfg.sfxMode && typeof savedCfg.sound === "boolean") {
    cfg.sfxMode = savedCfg.sound ? "synth" : "off";
  }
  if (!SFX_MODES[cfg.sfxMode]) cfg.sfxMode = "synth";

  var bestData = loadJSON(STORE_BEST, {});
  function getBest(mode) {
    var b = bestData && bestData[mode];
    if (b && typeof b.score === "number") return b;
    return { score: 0, cps: 0 };
  }
  function updateBest(mode, score, cps) {
    var cur = getBest(mode);
    var changed = false;
    if (score > cur.score || (score === cur.score && cps > cur.cps)) {
      bestData[mode] = { score: score, cps: Number(cps.toFixed(2)) };
      saveJSON(STORE_BEST, bestData);
      changed = true;
    }
    return changed;
  }

  function activeSfxMode() {
    if (cfg.sfxMode === "wonderhoy" && cfg.char !== "emu") return "voice";
    return cfg.sfxMode;
  }

  /* ---------------- 音效（Web Audio 合成 + 音频池） ---------------- */
  var audioCtx = null;
  var audioPools = {}; // url -> { idx, list: HTMLAudioElement[], failed: boolean }
  var POOL_SIZE = 5;

  function ensureAudio() {
    if (cfg.sfxMode === "off") return null;
    if (!audioCtx) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(function () {});
    }
    return audioCtx;
  }

  function getPool(url) {
    if (!audioPools[url]) {
      var list = [];
      for (var i = 0; i < POOL_SIZE; i++) {
        var a = new Audio();
        a.preload = "auto";
        a.src = url;
        list.push(a);
      }
      audioPools[url] = { idx: 0, list: list, failed: false };
    }
    return audioPools[url];
  }

  function preloadUrl(url) {
    if (!url) return;
    getPool(url);
  }

  function playUrl(url, onFallback) {
    if (!url) {
      if (onFallback) onFallback();
      return;
    }
    var pool = getPool(url);
    var el = pool.list[pool.idx % POOL_SIZE];
    pool.idx = (pool.idx + 1) % POOL_SIZE;
    try {
      el.currentTime = 0;
      var p = el.play();
      if (p && typeof p.catch === "function") {
        p.catch(function () {
          if (onFallback) onFallback();
        });
      }
    } catch (e) {
      if (onFallback) onFallback();
    }
  }

  function playTone(freq, dur, type, vol, endFreq) {
    var ctx = ensureAudio();
    if (!ctx) return;
    var now = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = type || "triangle";
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
    gain.gain.setValueAtTime(vol || 0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  function sfxSynthHit(combo) {
    var base = 520 + Math.min(combo, 40) * 6;
    playTone(base, 0.065, "triangle", 0.11, base * 1.18);
  }

  function sfxHit(combo) {
    var mode = activeSfxMode();
    if (mode === "off") return;
    if (mode === "wonderhoy") {
      playUrl(WONDERHOY_TAP_URL, function () {
        playUrl(VOICE_FILES.emu, function () {
          sfxSynthHit(combo);
        });
      });
      return;
    }
    if (mode === "voice") {
      var voiceUrl = VOICE_FILES[cfg.char];
      if (voiceUrl) {
        playUrl(voiceUrl, function () {
          sfxSynthHit(combo);
        });
      } else {
        sfxSynthHit(combo);
      }
      return;
    }
    sfxSynthHit(combo);
  }

  function sfxMiss() {
    if (activeSfxMode() === "off") return;
    playTone(170, 0.22, "sawtooth", 0.12, 95);
  }

  function sfxEnd() {
    if (activeSfxMode() === "off") return;
    playTone(523, 0.11, "triangle", 0.1);
    setTimeout(function () { playTone(659, 0.11, "triangle", 0.1); }, 85);
    setTimeout(function () { playTone(784, 0.22, "triangle", 0.11); }, 170);
  }

  /* ---------------- DOM 引用 ---------------- */
  var frame = document.getElementById("tap-frame");
  var rowsEl = document.getElementById("tap-rows");
  var overlay = document.getElementById("tap-overlay");
  var keysBar = document.getElementById("tap-keys-bar");
  var flashEl = document.getElementById("tap-flash");

  var elTime = document.getElementById("tap-time");
  var elScore = document.getElementById("tap-score");
  var elCps = document.getElementById("tap-cps");
  var elBest = document.getElementById("tap-best");

  var elModeDesc = document.getElementById("tap-mode-desc");
  var elModeBtns = document.querySelectorAll("[data-mode]");
  var elCharNowImg = document.getElementById("tap-char-now-img");
  var elCharNowName = document.getElementById("tap-char-now-name");
  var elCharsGrid = document.getElementById("tap-chars");
  var elSfxModes = document.getElementById("tap-sfx-modes");
  var elSfxWonderhoy = document.getElementById("tap-sfx-wonderhoy");
  var elSfxNote = document.getElementById("tap-sfx-note");
  var elKeybinds = document.getElementById("tap-keybinds");
  var elRestartBtn = document.getElementById("tap-restart");
  var elBestList = document.getElementById("tap-best-list");

  /* ---------------- 状态机 ---------------- */
  var state = "ready"; // ready | playing | over
  var score = 0;
  var startAt = 0;
  var rafId = 0;
  var overAt = 0;
  var listeningCol = -1;
  var queue = [];
  var rowNodes = [];
  var lastHitRow = null;

  function randomCol(prev) {
    var c = Math.floor(Math.random() * COLS);
    if (c === prev && Math.random() < 0.45) {
      c = (c + 1 + Math.floor(Math.random() * (COLS - 1))) % COLS;
    }
    return c;
  }

  function renderSfxUI() {
    var isEmu = cfg.char === "emu";
    var mode = activeSfxMode();

    if (elSfxWonderhoy) elSfxWonderhoy.hidden = !isEmu;
    if (elSfxModes) {
      elSfxModes.classList.toggle("has-wonderhoy", isEmu);
      elSfxModes.querySelectorAll("[data-sfx]").forEach(function (btn) {
        var on = btn.dataset.sfx === mode;
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-pressed", String(on));
      });
    }

    if (!elSfxNote) return;
    if (mode === "off") {
      elSfxNote.textContent = "已静音";
    } else if (mode === "synth") {
      elSfxNote.textContent = "清脆合成音效（零延迟）";
    } else if (mode === "wonderhoy") {
      elSfxNote.textContent = "外部 Wonderhoy 音效（加载失败时自动回退到笑梦语音）";
    } else if (mode === "voice") {
      if (!VOICE_FILES[cfg.char]) {
        elSfxNote.textContent = "世界跳跳暂无该角色语音，已自动使用合成音效";
      } else if (cfg.char === "miku") {
        elSfxNote.textContent = "当前使用世界跳跳语音：miku_mmj_1.mp3";
      } else {
        elSfxNote.textContent = "已启用世界跳跳角色语音";
      }
    }
  }

  function preloadActiveSfx() {
    var mode = activeSfxMode();
    if (mode === "voice" && VOICE_FILES[cfg.char]) {
      preloadUrl(VOICE_FILES[cfg.char]);
    } else if (mode === "wonderhoy") {
      preloadUrl(WONDERHOY_TAP_URL);
      preloadUrl(VOICE_FILES.emu);
    }
  }

  function applyChar() {
    var ch = findChar(cfg.char);
    frame.style.setProperty("--char-color", ch.color);
    elCharNowImg.src = avatarSrc(ch.slug);
    elCharNowImg.alt = ch.name;
    elCharNowName.textContent = ch.name;

    elCharsGrid.querySelectorAll(".tap__char-btn").forEach(function (b) {
      b.classList.toggle("is-active", b.dataset.slug === ch.slug);
    });

    rowsEl.querySelectorAll(".tap__tile img").forEach(function (img) {
      img.src = avatarSrc(ch.slug);
      img.alt = ch.name;
    });

    renderSfxUI();
    preloadActiveSfx();
  }

  function renderChars() {
    elCharsGrid.innerHTML = CHARS.map(function (ch) {
      return '<button type="button" class="tap__char-btn" data-slug="' + ch.slug +
        '" title="' + ch.name + '" style="--c:' + ch.color + '">' +
        '<img src="' + avatarSrc(ch.slug) + '" alt="' + ch.name + '" loading="lazy">' +
        "</button>";
    }).join("");

    elCharsGrid.addEventListener("click", function (e) {
      var btn = e.target.closest(".tap__char-btn");
      if (!btn) return;
      cfg.char = btn.dataset.slug;
      saveJSON(STORE_CFG, cfg);
      applyChar();
      if (state !== "playing") showReadyOverlay();
    });
  }

  function keyLabel(k) {
    if (k === " ") return "SPC";
    return k.toUpperCase();
  }

  function renderKeys() {
    keysBar.innerHTML = cfg.keys.map(function (k) {
      return "<span>" + keyLabel(k) + "</span>";
    }).join("");

    elKeybinds.innerHTML = cfg.keys.map(function (k, idx) {
      return '<button type="button" class="tap__key-btn" data-col="' + idx +
        '" title="点击改键">' + keyLabel(k) + "</button>";
    }).join("");
  }

  function renderModes() {
    elModeBtns.forEach(function (btn) {
      btn.classList.toggle("is-active", btn.dataset.mode === cfg.mode);
    });
    elModeDesc.textContent = MODES[cfg.mode].desc;
    elBest.textContent = String(getBest(cfg.mode).score);
    renderBestList();
  }

  function renderBestList() {
    var order = ["normal", "endless", "practice"];
    elBestList.innerHTML = order.map(function (m) {
      var b = getBest(m);
      return '<div class="tap__best-item">' +
        "<span>" + MODES[m].label + "</span>" +
        "<strong>" + b.score + "</strong>" +
        "<small>" + (b.cps ? b.cps.toFixed(1) + " CPS" : "暂无") + "</small>" +
        "</div>";
    }).join("");
  }

  function buildRow(targetCol, rowIndex, isNew) {
    var ch = findChar(cfg.char);
    var row = document.createElement("div");
    row.className = "tap__row" + (isNew ? " is-new" : "");
    row.dataset.row = String(rowIndex);
    row.style.transform = "translateY(" + ((VISIBLE_ROWS - 1 - rowIndex) * 100) + "%)";

    for (var c = 0; c < COLS; c++) {
      var cell = document.createElement("button");
      cell.type = "button";
      cell.className = "tap__cell";
      cell.dataset.col = String(c);
      cell.setAttribute("aria-label", "第 " + (c + 1) + " 列");
      if (c === targetCol) {
        var tile = document.createElement("span");
        tile.className = "tap__tile";
        var img = document.createElement("img");
        img.src = avatarSrc(ch.slug);
        img.alt = ch.name;
        img.draggable = false;
        tile.appendChild(img);
        cell.appendChild(tile);
      }
      row.appendChild(cell);
    }
    return row;
  }

  function resetBoard() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (lastHitRow && lastHitRow.parentNode) {
      lastHitRow.parentNode.removeChild(lastHitRow);
      lastHitRow = null;
    }
    rowsEl.innerHTML = "";
    queue = [];
    rowNodes = [];
    score = 0;
    startAt = 0;

    var prev = -1;
    for (var i = 0; i < VISIBLE_ROWS + 1; i++) {
      var col = randomCol(prev);
      prev = col;
      queue.push(col);
      var node = buildRow(col, i, false);
      rowNodes.push(node);
      rowsEl.appendChild(node);
    }

    elScore.textContent = "0";
    elCps.textContent = "0.00";
    elTime.textContent = cfg.mode === "normal" ? NORMAL_SECONDS.toFixed(1) + "s" : "0.0s";
    elBest.textContent = String(getBest(cfg.mode).score);
  }

  function showReadyOverlay() {
    state = "ready";
    var ch = findChar(cfg.char);
    overlay.innerHTML =
      '<div class="tap__modal">' +
        '<div class="tap__modal-avatar"><img src="' + avatarSrc(ch.slug) + '" alt="' + ch.name + '"></div>' +
        "<h2>戳戳" + ch.name + "</h2>" +
        '<p class="tap__modal-sub">从最底部一行开始，点中头像或按 <b>' +
        cfg.keys.map(keyLabel).join(" ") + "</b>。第一下即刻计时！</p>" +
        '<div class="tap__modal-actions">' +
          '<button type="button" class="btn btn--primary" id="tap-start-btn">开始游戏</button>' +
        "</div>" +
      "</div>";
    overlay.classList.add("is-on");

    var startBtn = document.getElementById("tap-start-btn");
    if (startBtn) {
      startBtn.addEventListener("click", function () {
        overlay.classList.remove("is-on");
        state = "playing";
        ensureAudio();
      });
    }
  }

  function rankText(s, mode) {
    if (mode === "practice") return "热身完成";
    if (mode === "endless") {
      if (s < 30) return "再试试手感？";
      if (s < 80) return "稳稳发挥";
      if (s < 160) return "节奏大师";
      if (s < 280) return "手速惊人！";
      return "您是触手怪？";
    }
    if (s < 40) return "再练一下？";
    if (s < 80) return "手感不错";
    if (s < 115) return "快手！";
    if (s < 145) return "神速！";
    return "人类极限？";
  }

  function finishGame(reason) {
    if (state === "over") return;
    state = "over";
    overAt = performance.now();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }

    var elapsed = startAt ? Math.max(0.05, (performance.now() - startAt) / 1000) : 0;
    var cps = elapsed > 0 ? score / (cfg.mode === "normal" && reason === "time" ? NORMAL_SECONDS : elapsed) : 0;
    elCps.textContent = cps.toFixed(2);
    if (cfg.mode === "normal" && reason === "time") elTime.textContent = "0.0s";

    var isNew = updateBest(cfg.mode, score, cps);
    elBest.textContent = String(getBest(cfg.mode).score);
    renderBestList();

    if (reason === "time") sfxEnd();

    var ch = findChar(cfg.char);
    var title = reason === "miss" ? "点错啦！" : "时间到！";
    var rank = rankText(score, cfg.mode);

    overlay.innerHTML =
      '<div class="tap__modal">' +
        '<div class="tap__modal-avatar"><img src="' + avatarSrc(ch.slug) + '" alt="' + ch.name + '"></div>' +
        "<h2>" + title + (isNew ? " · 新纪录" : "") + "</h2>" +
        '<div class="tap__result-grid">' +
          '<div class="tap__result-box"><span>得分</span><strong>' + score + "</strong></div>" +
          '<div class="tap__result-box"><span>CPS</span><strong>' + cps.toFixed(2) + "</strong></div>" +
          '<div class="tap__result-box"><span>最佳</span><strong>' + getBest(cfg.mode).score + "</strong></div>" +
        "</div>" +
        '<span class="tap__rank">' + rank + "</span>" +
        '<div class="tap__modal-actions">' +
          '<button type="button" class="btn btn--primary" id="tap-again-btn">再来一局</button>' +
        "</div>" +
      "</div>";
    overlay.classList.add("is-on");

    var again = document.getElementById("tap-again-btn");
    if (again) {
      again.addEventListener("click", function () {
        resetBoard();
        overlay.classList.remove("is-on");
        state = "playing";
        ensureAudio();
      });
    }
  }

  function tick() {
    if (state !== "playing" || !startAt) return;
    var elapsed = (performance.now() - startAt) / 1000;
    if (cfg.mode === "normal") {
      var remain = NORMAL_SECONDS - elapsed;
      if (remain <= 0) {
        elTime.textContent = "0.0s";
        finishGame("time");
        return;
      }
      elTime.textContent = remain.toFixed(1) + "s";
    } else {
      elTime.textContent = elapsed.toFixed(1) + "s";
    }
    var cps = elapsed > 0.08 ? score / elapsed : score;
    elCps.textContent = cps.toFixed(2);
    rafId = requestAnimationFrame(tick);
  }

  function flashLane(col) {
    flashEl.style.left = (col * 25) + "%";
    flashEl.classList.add("is-on");
    clearTimeout(flashLane._t);
    flashLane._t = setTimeout(function () {
      flashEl.classList.remove("is-on");
    }, 95);
  }

  function handleTap(col) {
    if (state === "over") return;
    if (state === "ready") {
      overlay.classList.remove("is-on");
      state = "playing";
    }
    if (!startAt) {
      startAt = performance.now();
      rafId = requestAnimationFrame(tick);
    }

    flashLane(col);
    var targetCol = queue[0];
    var bottomRow = rowNodes[0];

    if (col === targetCol) {
      score += 1;
      elScore.textContent = String(score);
      sfxHit(score);

      var hitCell = bottomRow.querySelector('[data-col="' + col + '"]');
      if (hitCell) {
        hitCell.classList.add("is-hit");
        var pop = document.createElement("span");
        pop.className = "tap__pop";
        pop.textContent = "+1";
        hitCell.appendChild(pop);
      }

      if (lastHitRow && lastHitRow.parentNode) {
        lastHitRow.parentNode.removeChild(lastHitRow);
      }
      lastHitRow = bottomRow;
      lastHitRow.dataset.row = "-1";
      lastHitRow.style.transform = "translateY(" + (VISIBLE_ROWS * 100) + "%)";

      queue.shift();
      rowNodes.shift();

      var newCol = randomCol(queue[queue.length - 1]);
      queue.push(newCol);
      var newNode = buildRow(newCol, VISIBLE_ROWS, true);
      rowNodes.push(newNode);
      rowsEl.appendChild(newNode);

      void newNode.offsetHeight;
      newNode.classList.remove("is-new");

      for (var i = 0; i < rowNodes.length; i++) {
        rowNodes[i].dataset.row = String(i);
        rowNodes[i].style.transform = "translateY(" + ((VISIBLE_ROWS - 1 - i) * 100) + "%)";
      }
    } else {
      sfxMiss();
      var missCell = bottomRow.querySelector('[data-col="' + col + '"]');
      if (missCell) {
        missCell.classList.remove("is-miss");
        void missCell.offsetWidth;
        missCell.classList.add("is-miss");
      }
      if (cfg.mode !== "practice") {
        finishGame("miss");
      }
    }
  }

  /* ---------------- 事件绑定 ---------------- */
  rowsEl.addEventListener("pointerdown", function (e) {
    if (state !== "playing") return;
    var cell = e.target.closest(".tap__cell");
    if (!cell) return;
    var row = cell.closest(".tap__row");
    var col = Number(cell.dataset.col);
    if (row && Number(row.dataset.row) !== 0) {
      return;
    }
    e.preventDefault();
    handleTap(col);
  });

  document.addEventListener("keydown", function (e) {
    if (e.repeat) return;
    var tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (listeningCol >= 0) {
      e.preventDefault();
      var k = e.key.toLowerCase();
      if (k === "escape") {
        listeningCol = -1;
        renderKeys();
        return;
      }
      if (k.length === 1 || k === " ") {
        cfg.keys[listeningCol] = k;
        saveJSON(STORE_CFG, cfg);
        listeningCol = -1;
        renderKeys();
      }
      return;
    }

    var key = e.key.toLowerCase();
    if (state === "over" && (key === " " || key === "enter")) {
      if (performance.now() - overAt > 450) {
        e.preventDefault();
        resetBoard();
        overlay.classList.remove("is-on");
        state = "playing";
      }
      return;
    }

    if (state === "ready" && (key === " " || key === "enter")) {
      e.preventDefault();
      overlay.classList.remove("is-on");
      state = "playing";
      ensureAudio();
      return;
    }

    if (state !== "playing") return;
    var colIdx = cfg.keys.indexOf(key);
    if (colIdx >= 0) {
      e.preventDefault();
      handleTap(colIdx);
    }
  });

  elModeBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var m = btn.dataset.mode;
      if (!MODES[m] || m === cfg.mode) return;
      cfg.mode = m;
      saveJSON(STORE_CFG, cfg);
      renderModes();
      resetBoard();
      showReadyOverlay();
    });
  });

  if (elSfxModes) {
    elSfxModes.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-sfx]");
      if (!btn) return;
      var sfx = btn.dataset.sfx;
      if (!SFX_MODES[sfx]) return;
      cfg.sfxMode = sfx;
      saveJSON(STORE_CFG, cfg);
      renderSfxUI();
      preloadActiveSfx();
      if (sfx !== "off") sfxHit(10);
    });
  }

  elKeybinds.addEventListener("click", function (e) {
    var btn = e.target.closest(".tap__key-btn");
    if (!btn) return;
    var col = Number(btn.dataset.col);
    listeningCol = col;
    elKeybinds.querySelectorAll(".tap__key-btn").forEach(function (b) {
      var active = Number(b.dataset.col) === col;
      b.classList.toggle("is-listening", active);
      b.textContent = active ? "按键..." : keyLabel(cfg.keys[Number(b.dataset.col)]);
    });
  });

  elRestartBtn.addEventListener("click", function () {
    resetBoard();
    overlay.classList.remove("is-on");
    state = "playing";
    ensureAudio();
  });

  /* ---------------- 初始化 ---------------- */
  renderChars();
  renderKeys();
  renderModes();
  applyChar();
  resetBoard();
  showReadyOverlay();
})();
