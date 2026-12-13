/* ============================================================
   花花Bot · KTV 歌词页主逻辑
   - 歌词：assets/data/ktv/<musicId>.json
   - 索引：assets/data/ktv-index.json（向下兼容退回 music.json）
   - 卡面：assets/data/ktv-cards.json（assets-esa 外链 + 断网降级）
   - 配色：assets/data/ktv-colors.json（内置全 26 角色兜底）
   ============================================================ */
(function () {
  "use strict";

  var root = document.getElementById("ktv");
  if (!root) return;

  /* 26 角色默认配置（ktv-colors.json 加载后会覆盖） */
  var CHARACTERS = {
    1:  { slug: "ichika",  cn: "一歌",   color: "#33aaee" },
    2:  { slug: "saki",    cn: "咲希",   color: "#ee6666" },
    3:  { slug: "honami",  cn: "穂波",   color: "#ee6644" },
    4:  { slug: "shiho",   cn: "志歩",   color: "#99dd22" },
    5:  { slug: "minori",  cn: "实乃里", color: "#ffccaa" },
    6:  { slug: "haruka",  cn: "遥",     color: "#99ccff" },
    7:  { slug: "airi",    cn: "爱莉",   color: "#ffaacc" },
    8:  { slug: "shizuku", cn: "雫",     color: "#99eecc" },
    9:  { slug: "kohane",  cn: "心羽",   color: "#ff6699" },
    10: { slug: "an",      cn: "杏",     color: "#00bbdd" },
    11: { slug: "akito",   cn: "彰人",   color: "#ff7722" },
    12: { slug: "toya",    cn: "冬弥",   color: "#0077dd" },
    13: { slug: "tsukasa", cn: "司",     color: "#ffbb00" },
    14: { slug: "emu",     cn: "笑梦",   color: "#ff66bb" },
    15: { slug: "nene",    cn: "宁宁",   color: "#33dd99" },
    16: { slug: "rui",     cn: "类",     color: "#bb88ee" },
    17: { slug: "kanade",  cn: "奏",     color: "#bb6688" },
    18: { slug: "mafuyu",  cn: "真冬",   color: "#8888cc" },
    19: { slug: "ena",     cn: "绘名",   color: "#ccaa88" },
    20: { slug: "mizuki",  cn: "瑞希",   color: "#ddaacc" },
    21: { slug: "miku",    cn: "初音",   color: "#33ccbb" },
    22: { slug: "rin",     cn: "铃",     color: "#ffcc11" },
    23: { slug: "len",     cn: "连",     color: "#ffee11" },
    24: { slug: "luka",    cn: "巡音",   color: "#ffbbcc" },
    25: { slug: "meiko",   cn: "MEIKO",  color: "#dd4444" },
    26: { slug: "kaito",   cn: "KAITO",  color: "#3366cc" }
  };

  var UNITS = {
    light_music_club: { label: "Leo/need", color: "#4455dd" },
    idol:             { label: "MORE MORE JUMP!", color: "#88dd44" },
    street:           { label: "Vivid BAD SQUAD", color: "#ee1166" },
    theme_park:       { label: "Wonderlands×Showtime", color: "#ff9900" },
    school_refusal:   { label: "25時、ナイトコードで。", color: "#884499" },
    vocaloid:         { label: "VIRTUAL SINGER", color: "#33ccbb" },
    other:            { label: "其他", color: "#8d85a0" }
  };

  var CUTOUT = "https://assets-esa.unipjsk.com/startapp/character/member_cutout/";
  var INTRO_SKIP = 7.6;

  var el = {
    jacket: document.getElementById("ktv-jacket"),
    jacketFallback: document.getElementById("ktv-jacket-fallback"),
    backdrop: document.getElementById("ktv-backdrop"),
    title: document.getElementById("ktv-title"),
    crumbTitle: document.getElementById("ktv-crumb-title"),
    sub: document.getElementById("ktv-sub"),
    badges: document.getElementById("ktv-badges"),
    prevSong: document.getElementById("ktv-prev-song"),
    nextSong: document.getElementById("ktv-next-song"),
    prevTrack: document.getElementById("ktv-prev-track"),
    nextTrack: document.getElementById("ktv-next-track"),
    openDrawer: document.getElementById("ktv-open-drawer"),
    stage: document.getElementById("ktv-stage"),
    cast: document.getElementById("ktv-cast"),
    overlay: document.getElementById("ktv-overlay"),
    reflection: document.getElementById("ktv-reflection"),
    countdown: document.getElementById("ktv-countdown"),
    rowTop: document.getElementById("ktv-row-top"),
    rowBottom: document.getElementById("ktv-row-bottom"),
    stageTrans: document.getElementById("ktv-stage-trans"),
    toggle: document.getElementById("ktv-toggle"),
    bar: document.getElementById("ktv-bar"),
    introMark: document.getElementById("ktv-intro-mark"),
    fill: document.getElementById("ktv-fill"),
    hoverTip: document.getElementById("ktv-hover-tip"),
    time: document.getElementById("ktv-time"),
    muteBtn: document.getElementById("ktv-mute"),
    volRange: document.getElementById("ktv-vol"),
    lyrics: document.getElementById("ktv-lyrics"),
    legend: document.getElementById("ktv-legend"),
    recenter: document.getElementById("ktv-recenter"),
    audio: document.getElementById("ktv-audio"),
    optRuby: document.getElementById("ktv-opt-ruby"),
    optTrans: document.getElementById("ktv-opt-trans"),
    optRomaji: document.getElementById("ktv-opt-romaji"),
    drawer: document.getElementById("ktv-drawer"),
    drawerBackdrop: document.getElementById("ktv-drawer-backdrop"),
    drawerClose: document.getElementById("ktv-drawer-close"),
    drawerSearch: document.getElementById("ktv-drawer-search"),
    drawerList: document.getElementById("ktv-drawer-list"),
    drawerCount: document.getElementById("ktv-drawer-count"),
    drawerRandom: document.getElementById("ktv-drawer-random")
  };

  var state = {
    song: null,
    songs: [],
    lyrics: null,
    cards: {},
    lines: [],
    items: [],
    current: -1,
    currentIds: [],
    next: -2,
    curKey: "",
    introSkip: INTRO_SKIP,
    playing: false,
    dragging: false,
    manualScrollUntil: 0,
    filterCid: null,
    drawerRendered: false,
    prevVol: 1,
    sweepLineId: -1,
    sweepVisualP: 0,
    sweepLastTs: 0,
    sweepRows: null,
    clockAudioT: null,
    clockWallTs: 0,
    cdKey: "",
    cdLine: -1,
    cdStep: -1
  };

  /* ---------- 工具函数 ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function fmt(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    var m = Math.floor(sec / 60);
    var s = Math.floor(sec % 60);
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  function getJSON(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(url + " -> " + r.status);
      return r.json();
    });
  }

  function hexToRgba(hex, alpha) {
    if (!hex || hex.charAt(0) !== "#" || hex.length < 7) {
      return "rgba(244, 120, 95, " + alpha + ")";
    }
    var n = parseInt(hex.slice(1, 7), 16);
    var r = (n >> 16) & 255;
    var g = (n >> 8) & 255;
    var b = n & 255;
    return "rgba(" + r + ", " + g + ", " + b + ", " + alpha + ")";
  }

  /* 官方色偏浅，正文压暗保可读；深色模式另做柔亮处理 */
  function shade(hex, k) {
    var n = parseInt((hex || "#f4785f").slice(1, 7), 16);
    var r = Math.round(((n >> 16) & 255) * (1 - k));
    var g = Math.round(((n >> 8) & 255) * (1 - k));
    var b = Math.round((n & 255) * (1 - k));
    return "#" + [r, g, b].map(function (v) {
      return ("0" + Math.max(0, Math.min(255, v)).toString(16)).slice(-2);
    }).join("");
  }

  function lift(hex, k) {
    var n = parseInt((hex || "#f4785f").slice(1, 7), 16);
    var r = Math.round(((n >> 16) & 255) + (255 - ((n >> 16) & 255)) * k);
    var g = Math.round(((n >> 8) & 255) + (255 - ((n >> 8) & 255)) * k);
    var b = Math.round((n & 255) + (255 - (n & 255)) * k);
    return "#" + [r, g, b].map(function (v) {
      return ("0" + Math.max(0, Math.min(255, v)).toString(16)).slice(-2);
    }).join("");
  }

  /* 舞台描边大字专用的纯正应援色：不再把浅色粉/蓝/薄荷压暗发脏；仅对极深蓝/红微提亮以防融进深色外描边 */
  function vividColor(hex) {
    var raw = (hex && hex.charAt(0) === "#" && hex.length >= 7) ? hex : "#f4785f";
    var n = parseInt(raw.slice(1, 7), 16);
    var r = (n >> 16) & 255;
    var g = (n >> 8) & 255;
    var b = n & 255;
    var lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    if (lum < 0.28) return lift(raw, 0.22);
    if (lum < 0.38) return lift(raw, 0.10);
    return raw;
  }

  function guestColor(name) {
    var s = String(name || "").toLowerCase();
    if (s.indexOf("gumi") >= 0) return "#66cc55";
    if (s.indexOf("テト") >= 0 || s.indexOf("teto") >= 0) return "#ee5566";
    if (s.indexOf("flower") >= 0 || s.indexOf("v flower") >= 0) return "#8866cc";
    if (s.indexOf("可不") >= 0 || s.indexOf("kafu") >= 0) return "#66aadd";
    if (s.indexOf("ユキ") >= 0 || s.indexOf("yuki") >= 0) return "#dd6677";
    if (s.indexOf("ia") >= 0) return "#ee99bb";
    if (s.indexOf("ずんだ") >= 0) return "#55bb66";
    return "#7ca8e8";
  }

  function performerInfo(pid) {
    var list = (state.lyrics && state.lyrics.performers) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].performerId === pid) return list[i];
    }
    return null;
  }

  function performerChar(pid) {
    var p = performerInfo(pid);
    return p ? p.characterId : null;
  }

  function colorOf(cid, fallbackName) {
    if (cid != null && CHARACTERS[cid]) return CHARACTERS[cid].color;
    return fallbackName ? guestColor(fallbackName) : "#f4785f";
  }

  function textColorOf(cid) {
    return shade(colorOf(cid), 0.26);
  }

  function overlayColorOf(cid) {
    return vividColor(colorOf(cid));
  }

  /* ---------- 歌词与注音渲染（严格保持 12 条渲染规则） ---------- */
  function renderRange(text, start, end, rubies) {
    var out = "";
    var plain = "";
    var i = start;
    function flushPlain() {
      if (plain) {
        out += '<span class="ktv-rb">' + plain + "</span>";
        plain = "";
      }
    }
    while (i < end) {
      var r = null;
      if (rubies) {
        for (var k = 0; k < rubies.length; k++) {
          if (rubies[k].from === i && rubies[k].to <= end) { r = rubies[k]; break; }
        }
      }
      if (r) {
        flushPlain();
        out += '<ruby><span class="ktv-rb">' + esc(text.slice(i, r.to)) + "</span><rt>" + esc(r.reading) + "</rt></ruby>";
        i = r.to;
      } else {
        plain += esc(text.charAt(i));
        i += 1;
      }
    }
    flushPlain();
    return out;
  }

  function renderSegment(line, seg, start, end, rubies) {
    var pids = seg.performerIds || [];

    /* 这一段自己的演唱者（去重）——同一句里「主句」和「括号副歌」演唱者常常不同，
       渐变必须按段算，否则整行会被并成一个合唱色带 */
    var segSeen = {};
    var segSingers = [];
    pids.forEach(function (pid) {
      var sid = performerChar(pid);
      if (sid == null || segSeen[sid] || !CHARACTERS[sid]) return;
      segSeen[sid] = 1;
      segSingers.push({ cid: sid, color: colorOf(sid) });
    });
    var segLg = segSingers.length >= 2 ? buildGradientStops(segSingers) : "";

    function wrap(cid, inner, extraClass) {
      var cls = "ktv-seg" + (extraClass || "") + (segLg ? " is-lg" : "");
      var style = cid
        ? "--c:" + colorOf(cid) + ";--ct:" + textColorOf(cid) + ";--co:" + overlayColorOf(cid)
        : "";
      if (segLg) style += (style ? ";" : "") + "--lg:" + segLg;
      var attrs = cid ? ' data-c="' + cid + '"' : "";
      return "<span class=\"" + cls + "\"" + attrs +
        (style ? ' style="' + style + '"' : "") + ">" + inner + "</span>";
    }

    function span(cid, s, e) {
      return wrap(cid, renderRange(line.text, s, e, rubies), "");
    }

    function byCharacters(list) {
      var html = "";
      var i = start;
      var unit = 0;
      while (i < end) {
        var r = null;
        for (var k = 0; k < rubies.length; k++) {
          if (rubies[k].from === i && rubies[k].to <= end) { r = rubies[k]; break; }
        }
        var next = r ? r.to : i + 1;
        var cid = performerChar(list[unit % list.length]);
        var inner = r
          ? '<ruby><span class="ktv-rb">' + esc(line.text.slice(i, r.to)) + "</span><rt>" + esc(r.reading) + "</rt></ruby>"
          : '<span class="ktv-rb">' + esc(line.text.charAt(i)) + "</span>";
        html += wrap(cid, inner, " ktv-char");
        i = next;
        unit += 1;
      }
      return html;
    }

    if (pids.length <= 1) {
      return span(pids[0] ? performerChar(pids[0]) : null, start, end);
    }

    var raw = line.text.slice(start, end);
    var words = [];
    var re = /\S+/g;
    var m;
    while ((m = re.exec(raw))) {
      words.push([start + m.index, start + m.index + m[0].length]);
    }

    /* 括号内整段视为一个词，避免 "(oh" 与 "yeah)" 被拆色 */
    var tokens = [];
    var depth = 0;
    var cur = null;
    words.forEach(function (w) {
      if (!cur) cur = [w[0], w[1]];
      else cur[1] = w[1];
      var s = line.text.slice(w[0], w[1]);
      depth += (s.match(/[（(]/g) || []).length - (s.match(/[）)]/g) || []).length;
      if (depth <= 0) { tokens.push(cur); cur = null; depth = 0; }
    });
    if (cur) tokens.push(cur);

    /* 无空格（日文）多人齐唱 → 单字轮换分色 */
    if (tokens.length < 2) {
      return byCharacters(pids);
    }

    var html = "";
    var cursor = start;
    tokens.forEach(function (t, i) {
      var pi = Math.min(pids.length - 1, Math.floor(i * pids.length / tokens.length));
      var cid = performerChar(pids[pi]);
      if (t[0] > cursor) html += esc(line.text.slice(cursor, t[0]));
      html += span(cid, t[0], t[1]);
      cursor = t[1];
    });
    if (cursor < end) html += esc(line.text.slice(cursor, end));
    return html;
  }

  function renderLine(line) {
    var rubies = line.ruby || [];
    var segs = line.segments && line.segments.length
      ? line.segments
      : [{ text: line.text, performerIds: line.performerIds || [] }];

    var html = "";
    var cursor = 0;
    segs.forEach(function (seg) {
      var idx = line.text.indexOf(seg.text, cursor);
      var start = idx >= 0 ? idx : cursor;
      var end = Math.min(start + seg.text.length, line.text.length);
      cursor = end;
      html += renderSegment(line, seg, start, end, rubies);
    });

    return html || '<span class="ktv-rb">' + esc(line.text) + "</span>";
  }

  /* ---------- 卡面舞台 ---------- */
  function pickCard(cid, avoid) {
    var ch = CHARACTERS[cid];
    if (!ch) return null;
    var pool = state.cards[ch.slug] || [];
    if (!pool.length) return null;
    var pick = pool[Math.floor(Math.random() * pool.length)].asset;
    var guard = 0;
    while (avoid && pick === avoid && pool.length > 1 && guard++ < 8) {
      pick = pool[Math.floor(Math.random() * pool.length)].asset;
    }
    return pick;
  }

  function cardUrl(asset) {
    return CUTOUT + asset + "/normal.png";
  }

  function showCastFallback(item, ch, fallbackName) {
    if (item.querySelector(".ktv-cast__fallback")) return;
    var box = document.createElement("span");
    box.className = "ktv-cast__fallback";
    if (ch && ch.slug) {
      var av = document.createElement("img");
      av.src = "assets/img/avatars/" + ch.slug + ".png";
      av.alt = "";
      av.onerror = function () { av.remove(); };
      box.appendChild(av);
    } else {
      var badge = document.createElement("span");
      badge.className = "ktv-cast__guest-emblem";
      badge.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-mic"></use></svg>';
      box.appendChild(badge);
    }
    item.appendChild(box);
  }

  /* ---------- 角色卡面点击应援打 call 特效 ---------- */
  var fxLayer = null;
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function ensureFxLayer() {
    if (!fxLayer) {
      fxLayer = document.createElement("div");
      fxLayer.className = "ktv-fx-layer";
      fxLayer.setAttribute("aria-hidden", "true");
      document.body.appendChild(fxLayer);
    }
    return fxLayer;
  }

  function triggerCardCheer(item, cHex, displayName, clientX, clientY) {
    /* 1. 卡片弹跳反馈 */
    item.classList.remove("is-cheered");
    void item.offsetWidth;
    item.classList.add("is-cheered");
    setTimeout(function () { item.classList.remove("is-cheered"); }, 440);

    var rect = item.getBoundingClientRect();
    var x = typeof clientX === "number" && clientX > 0 ? clientX : (rect.left + rect.width / 2);
    var y = typeof clientY === "number" && clientY > 0 ? clientY : (rect.top + rect.height / 2);

    var layer = ensureFxLayer();

    /* 2. 全网页应援色荧光氛围光晕（演唱会荧光棒打 call 感） */
    var screen = document.createElement("span");
    screen.className = "ktv-fx-screen";
    screen.style.setProperty("--fx-c", cHex);
    screen.style.setProperty("--fx-x", x + "px");
    screen.style.setProperty("--fx-y", y + "px");
    layer.appendChild(screen);
    setTimeout(function () { screen.remove(); }, 820);

    if (reduceMotion) return;

    /* 3. 点击处应援色扩散波纹 */
    var ring = document.createElement("span");
    ring.className = "ktv-fx-ring";
    ring.style.left = x + "px";
    ring.style.top = y + "px";
    ring.style.setProperty("--fx-c", cHex);
    layer.appendChild(ring);
    setTimeout(function () { ring.remove(); }, 720);

    /* 4. 浮出角色名应援小气泡 */
    var tag = document.createElement("span");
    tag.className = "ktv-fx-tag";
    tag.style.left = x + "px";
    tag.style.top = y + "px";
    tag.style.setProperty("--fx-c", cHex);
    tag.textContent = "✦ " + displayName;
    layer.appendChild(tag);
    setTimeout(function () { tag.remove(); }, 820);

    /* 5. 18 颗角色应援色星芒 / 四叶草 / 音符粒子向全屏扩散 */
    var shapes = ["#i-sparkle", "#i-clover", "#i-star", "#i-heart", "#i-music"];
    for (var i = 0; i < 18; i++) {
      var angle = (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.32;
      var dist = 65 + Math.random() * 145;
      var dx = Math.cos(angle) * dist;
      var dy = Math.sin(angle) * dist - 22;
      var sz = 11 + Math.round(Math.random() * 10);
      var rot = Math.round((Math.random() - 0.5) * 240);
      var sym = shapes[i % shapes.length];
      var color = i % 3 === 0 ? lift(cHex, 0.35) : cHex;

      var sp = document.createElement("span");
      sp.className = "ktv-fx-spark";
      sp.style.left = x + "px";
      sp.style.top = y + "px";
      sp.style.setProperty("--fx-c", color);
      sp.style.setProperty("--fx-sz", sz + "px");
      sp.style.setProperty("--dx", dx.toFixed(1) + "px");
      sp.style.setProperty("--dy", dy.toFixed(1) + "px");
      sp.style.setProperty("--rot", rot + "deg");
      sp.innerHTML = '<svg class="icon" style="width:100%;height:100%"><use href="' + sym + '"></use></svg>';
      layer.appendChild(sp);
      (function (node) {
        setTimeout(function () { node.remove(); }, 900);
      })(sp);
    }
  }

  /* ---------- 鼠标悬停卡面区时冻结宽度布局（只变清晰/亮暗，移开后再丝滑跟进） ---------- */
  function lockCastLayout() {
    if (!el.cast || el.cast.classList.contains("is-layout-locked")) return;
    var items = el.cast.querySelectorAll(".ktv-cast__item");
    if (!items.length) return;
    var widths = [];
    for (var i = 0; i < items.length; i++) {
      widths.push(Math.max(1, items[i].getBoundingClientRect().width));
    }
    for (var j = 0; j < items.length; j++) {
      items[j].style.flexGrow = widths[j].toFixed(2);
    }
    el.cast.classList.add("is-layout-locked");
    syncReflection();
  }

  function unlockCastLayout() {
    if (!el.cast || !el.cast.classList.contains("is-layout-locked")) return;
    var items = el.cast.querySelectorAll(".ktv-cast__item");
    for (var i = 0; i < items.length; i++) {
      items[i].style.removeProperty("flex-grow");
    }
    el.cast.classList.remove("is-layout-locked");
    syncReflection();
  }

  function buildCast() {
    var performers = (state.lyrics && state.lyrics.performers) || [];
    el.cast.innerHTML = "";
    performers.forEach(function (p) {
      var ch = p.characterId != null ? CHARACTERS[p.characterId] : null;
      var displayName = ch ? ch.cn : p.name;
      var cHex = colorOf(p.characterId, p.name);
      var item = document.createElement("div");
      item.className = "ktv-cast__item";
      item.setAttribute("role", "button");
      item.setAttribute("tabindex", "0");
      if (p.characterId != null) item.setAttribute("data-cid", String(p.characterId));
      item.setAttribute("data-pid", String(p.performerId || ""));
      item.setAttribute("title", "点击换卡并为 " + displayName + " 应援");
      item.setAttribute("aria-label", displayName + "：点击换卡并应援");
      item.style.setProperty("--c", cHex);

      var asset = p.characterId != null ? pickCard(p.characterId) : null;
      var img = document.createElement("img");
      img.alt = displayName + " 卡面";
      img.loading = "lazy";
      img.decoding = "async";
      if (asset) {
        img.src = cardUrl(asset);
        img.setAttribute("data-asset", asset);
        img.addEventListener("error", function () {
          img.style.display = "none";
          showCastFallback(item, ch, displayName);
        });
        img.addEventListener("load", function () {
          img.style.display = "block";
          item.classList.remove("is-swapping");
          var fb = item.querySelector(".ktv-cast__fallback");
          if (fb) fb.remove();
        });
      } else {
        img.style.display = "none";
        showCastFallback(item, ch, displayName);
      }

      item.appendChild(img);

      var name = document.createElement("span");
      name.className = "ktv-cast__name";
      name.innerHTML = '<i class="ktv-cast__dot" aria-hidden="true"></i><span>' + esc(displayName) + "</span>";
      item.appendChild(name);

      /* 点击卡面：换一张随机卡面 + 同时触发应援打 call 特效 */
      function swapCardFace() {
        if (!ch) return;
        var next = pickCard(p.characterId, img.getAttribute("data-asset"));
        if (!next) return;
        item.classList.add("is-swapping");
        img.setAttribute("data-asset", next);
        img.src = cardUrl(next);
        syncReflection();
      }

      item.addEventListener("click", function (e) {
        swapCardFace();
        triggerCardCheer(item, cHex, displayName, e.clientX, e.clientY);
      });
      item.addEventListener("keydown", function (e) {
        if (e.target !== item) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          swapCardFace();
          triggerCardCheer(item, cHex, displayName);
        }
      });

      el.cast.appendChild(item);
    });
    syncReflection();
  }

  /* ---------- 舞台氛围光随演唱者动态染色 ---------- */
  function updateStageGlow(activeCids) {
    if (!el.stage) return;
    if (!activeCids || !activeCids.length) {
      el.stage.style.removeProperty("--ktv-glow-1");
      el.stage.style.removeProperty("--ktv-glow-2");
      return;
    }
    var c1 = colorOf(activeCids[0]);
    var c2 = colorOf(activeCids[activeCids.length > 1 ? 1 : 0]);
    el.stage.style.setProperty("--ktv-glow-1", hexToRgba(c1, 0.34));
    el.stage.style.setProperty("--ktv-glow-2", hexToRgba(c2, 0.28));
  }

  /* ---------- 字幕区背景：上方卡面的倒影（就地更新 flex-grow 与 src，与上方卡面同速丝滑同步滑动不闪跳） ---------- */
  var lastReflKey = "";
  function syncReflection() {
    if (!el.reflection || !el.cast) return;
    var items = el.cast.querySelectorAll(".ktv-cast__item");
    var locked = el.cast.classList.contains("is-layout-locked");
    var entries = [];
    Array.prototype.forEach.call(items, function (it) {
      var img = it.querySelector("img");
      var src = img ? img.getAttribute("src") : "";
      if (!src) return;
      var grow = locked && it.style.flexGrow
        ? it.style.flexGrow
        : (it.classList.contains("is-singing") ? "1.8" : "1");
      entries.push({ src: src, grow: grow });
    });
    var key = entries.map(function (e) { return e.src + "@" + e.grow; }).join("|");
    if (key === lastReflKey) return;
    lastReflKey = key;

    var existing = el.reflection.children;
    if (existing.length === entries.length) {
      for (var i = 0; i < entries.length; i++) {
        var rImg = existing[i];
        if (rImg.getAttribute("src") !== entries[i].src) {
          rImg.setAttribute("src", entries[i].src);
        }
        rImg.style.flexGrow = entries[i].grow;
      }
      return;
    }

    var html = "";
    entries.forEach(function (e) {
      html += '<img alt="" src="' + esc(e.src) + '" style="flex-grow:' + esc(e.grow) +
        '" loading="lazy" decoding="async">';
    });
    el.reflection.innerHTML = html;
  }

  /* ---------- 高亮、预读与同步滚动 ---------- */
  function beatSecOf() {
    var bpm = state.song && Number(state.song.bpm);
    if (!isFinite(bpm) || bpm <= 0) return 0.6;
    var beat = 60 / bpm;
    /* 185+ BPM 极快曲（如 200/240 BPM）取二分拍防闪太快；<65 BPM 极慢曲取八分拍 */
    if (bpm > 185) beat *= 2;
    else if (bpm < 65) beat *= 0.5;
    return beat;
  }

  /* 返回本句真实开唱时刻（优先首字 words[0].start，偏差过大则回退 line.start） */
  function vocalStartOf(line) {
    if (!line) return 0;
    var s = line.start || 0;
    var ws = line.words;
    if (ws && ws.length && typeof ws[0].start === "number") {
      if (ws[0].start >= s - 0.2 && ws[0].start <= s + 0.8) {
        return ws[0].start;
      }
    }
    return s;
  }

  function groupAt(t) {
    var lines = state.lines;
    var PREVIEW_LEAD = 2.5;
    var COUNTDOWN_LEAD = Math.max(2.6, beatSecOf() * 5.2);

    var idx = -1;
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].start <= t + 0.001) idx = i;
      else break;
    }
    var isIdleGap = idx < 0;
    if (!isIdleGap) {
      var lineEnd = lines[idx].end || (lines[idx].start + 3);
      var nextLine = idx + 1 < lines.length ? lines[idx + 1] : null;
      /* 两句之间若是短换气（< 1.8s，如 Tell Your World 0.46s），保持上一句完整停留在舞台上直到下一句无缝接棒，
         彻底消除极短空隙里「旧句闪没 → 预读孤悬跳大 → 角色卡闪灰缩窄」的闪烁 */
      var holdUntil = (nextLine && (nextLine.start - lineEnd) < 1.8)
        ? nextLine.start
        : (lineEnd + 0.5);
      if (t > holdUntil) isIdleGap = true;
    }
    if (isIdleGap) {
      var nxt = -1;
      for (var j = 0; j < lines.length; j++) {
        if (lines[j].start > t) { nxt = j; break; }
      }
      /* 间奏/前奏里也常显下一句，KTV 双行字幕不出现空行 */
      return { ids: [], next: nxt };
    }

    var ids = [idx];
    var k = idx + 1;
    while (
      k < lines.length &&
      lines[k].start - lines[idx].start < 0.15 &&
      lines[k].start <= (lines[idx].end || lines[idx].start + 3) + 0.05
    ) {
      ids.push(k);
      k += 1;
    }

    /* 始终带上下一句：KTV 是一句接一句，另一行不留白 */
    var next = k < lines.length ? k : -1;
    return { ids: ids, next: next };
  }

  function scrollToCurrentLine(force) {
    if (!force && Date.now() < state.manualScrollUntil) return;
    var ids = state.currentIds;
    var last = ids && ids.length ? state.items[ids[ids.length - 1]] : null;
    if (!last || !el.lyrics) return;
    var box = el.lyrics;
    var boxRect = box.getBoundingClientRect();
    var liRect = last.getBoundingClientRect();
    var delta = liRect.top - boxRect.top;
    box.scrollTop = Math.max(0, box.scrollTop + delta - (box.clientHeight - liRect.height) / 2);
    if (el.recenter) el.recenter.hidden = true;
  }

  /* 点亮卡面 + 舞台氛围光：pids 为当前实际在唱的演唱者 */
  function applyActiveCasters(pids) {
    var key = (pids || []).join("|");
    if (key === state.castKey) return;
    state.castKey = key;

    var cast = el.cast.querySelectorAll(".ktv-cast__item");
    var activeMap = {};
    var activePids = {};
    var activeColors = [];
    (pids || []).forEach(function (pid) {
      var p = performerInfo(pid);
      var cid = p ? p.characterId : null;
      if (!activePids[pid]) {
        activePids[pid] = true;
        activeColors.push(colorOf(cid, p && p.name));
      }
      if (cid != null && !activeMap[cid]) {
        activeMap[cid] = true;
      }
    });

    Array.prototype.forEach.call(cast, function (item) {
      var cid = item.getAttribute("data-cid");
      var pid = item.getAttribute("data-pid");
      var on = (cid && !!activeMap[cid]) || (pid && !!activePids[pid]);
      item.classList.toggle("is-singing", on);
    });
    syncReflection();

    if (el.stage) {
      if (!activeColors.length) {
        el.stage.style.removeProperty("--ktv-glow-1");
        el.stage.style.removeProperty("--ktv-glow-2");
        el.stage.style.removeProperty("--ktv-glow-3");
        el.stage.style.removeProperty("--ktv-halo");
        el.stage.style.removeProperty("--ktv-halo-dark");
      } else {
        var c1 = activeColors[0];
        var c2 = activeColors.length > 1 ? activeColors[1] : c1;
        var c3 = activeColors.length > 2 ? activeColors[2] : c2;
        el.stage.style.setProperty("--ktv-glow-1", hexToRgba(c1, 0.36));
        el.stage.style.setProperty("--ktv-glow-2", hexToRgba(c2, 0.32));
        el.stage.style.setProperty("--ktv-glow-3", hexToRgba(c3, 0.30));
        el.stage.style.setProperty("--ktv-halo", hexToRgba(c1, 0.65));
        el.stage.style.setProperty("--ktv-halo-dark", hexToRgba(c1, 0.55));
      }
    }
  }

  function setCurrent(ids, nxt) {
    if (!ids) ids = [];
    var key = ids.join(",") + "|" + nxt;
    if (key === state.curKey) return;
    state.curKey = key;
    state.currentIds = ids;
    state.current = ids.length ? ids[ids.length - 1] : -1;
    state.next = nxt;

    state.items.forEach(function (li, i) {
      li.classList.toggle("is-current", ids.indexOf(i) >= 0);
    });

    /* 收集这一句的演唱者；「主句 + 括号副歌」混排时先只点亮第一段的演唱者，
       剩下的交给扫色过程按段切换（见 updateKaraokeSweep） */
    var allPids = [];
    ids.forEach(function (idx) {
      var line = state.lines[idx];
      if (!line) return;
      (line.segments || []).forEach(function (seg) {
        (seg.performerIds || []).forEach(function (pid) { allPids.push(pid); });
      });
    });
    var headLine = ids.length ? state.lines[ids[ids.length - 1]] : null;
    if (headLine && lineHasMixedSegments(headLine)) {
      allPids = segmentPidsAt(headLine, 0);
    }
    state.castKey = "";
    applyActiveCasters(allPids);

    scrollToCurrentLine(false);
    renderOverlay(ids, nxt);
  }

  function lineSingers(line) {
    var seen = {};
    var out = [];
    (line.segments || []).forEach(function (seg) {
      (seg.performerIds || []).forEach(function (pid) {
        var cid = performerChar(pid);
        if (cid == null || seen[cid] || !CHARACTERS[cid]) return;
        seen[cid] = 1;
        out.push({ cid: cid, color: colorOf(cid) });
      });
    });
    return out;
  }

  /* 这一行里各分段的演唱者是否不同（例如「主句 1 人 + 括号副歌全员」） */
  function lineHasMixedSegments(line) {
    if (!line || !line.segments || line.segments.length < 2) return false;
    var sig = function (seg) { return (seg.performerIds || []).slice().sort().join("|"); };
    var first = sig(line.segments[0]);
    for (var i = 1; i < line.segments.length; i++) {
      if (sig(line.segments[i]) !== first) return true;
    }
    return false;
  }

  /* 扫色进度 p（0~1，按字数占比）落在哪一段 → 返回那一段的演唱者 */
  function segmentPidsAt(line, p) {
    var segs = (line && line.segments) || [];
    if (!segs.length) return [];
    var total = (line.text || "").length || 1;
    var acc = 0;
    for (var i = 0; i < segs.length; i++) {
      var len = (segs[i].text || "").length;
      if (p <= (acc + len) / total + 1e-6 || i === segs.length - 1) {
        return segs[i].performerIds || [];
      }
      acc += len;
    }
    return [];
  }

  /* 多人同句 180° 竖向粉彩渐变：精确作用于正文 .ktv-rb 与注音 rt 各自的 inline 字心，
     彻底避免注音吞掉首位角色颜色；每人保留独立色带 + 柔和过渡，折行后每行仍独立完整渐变 */
  function buildGradientStops(singers) {
    var n = singers.length;
    var cols = singers.map(function (s) { return vividColor(s.color); });
    var stops = [];
    var topP = 12;
    var botP = 88;
    var band = (botP - topP) / n;
    var blend = Math.min(4.5, band * 0.24);
    for (var i = 0; i < n; i++) {
      var a = topP + band * i;
      var b = topP + band * (i + 1);
      var s0 = i === 0 ? 0 : (a + blend);
      var s1 = i === n - 1 ? 100 : (b - blend);
      if (s1 < s0) {
        var m = (s0 + s1) / 2;
        s0 = m;
        s1 = m;
      }
      stops.push(cols[i] + " " + s0.toFixed(1) + "%");
      stops.push(cols[i] + " " + s1.toFixed(1) + "%");
    }
    return "linear-gradient(180deg, " + stops.join(", ") + ")";
  }

  function renderOverlay(ids, nxt) {
    if (!el.rowTop || !el.rowBottom) return;

    el.rowTop.className = "ktv__row ktv__row--top";
    el.rowBottom.className = "ktv__row ktv__row--bottom";
    el.rowTop.innerHTML = "";
    el.rowBottom.innerHTML = "";
    el.rowTop.style.removeProperty("--lg");
    el.rowBottom.style.removeProperty("--lg");

    var rows = [el.rowTop, el.rowBottom];
    var used = [false, false];
    var hasContent = false;
    var activeTrans = [];

    if (ids && ids.length) {
      var head = ids[0];
      var slot = head % 2;
      if (used[slot]) slot = 1 - slot;

      var parts = ids.map(function (i) {
        var ln = state.lines[i];
        if (ln && ln.translation) {
          var tNorm = ln.translation.replace(/\s+/g, "").toLowerCase();
          var jNorm = (ln.text || "").replace(/\s+/g, "").toLowerCase();
          if (tNorm && tNorm !== jNorm) activeTrans.push(ln.translation);
        }
        return renderLine(ln);
      });

      var row = rows[slot];
      var mergedHtml = parts.join(" ");
      /* 双层动漫描边舞台字：底层统一绘纯白填色 + 深色外描边 + 外发光；顶层零描边绘纯正官方应援色（含逐字轴时从左到右丝滑扫色） */
      row.innerHTML =
        '<span class="ktv__karaoke">' +
          '<span class="ktv__text ktv__text--base">' + mergedHtml + "</span>" +
          '<span class="ktv__text ktv__text--fill" aria-hidden="true">' + mergedHtml + "</span>" +
        "</span>";
      row.classList.add("is-current");

      /* 渐变已下沉到每个分段（.ktv-seg.is-lg），这里不再给整行套色带 */
      used[slot] = true;
      hasContent = true;
    }

    if (nxt >= 0 && state.lines[nxt]) {
      var slot2 = nxt % 2;
      if (!used[slot2]) {
        var r2 = rows[slot2];
        r2.innerHTML = '<span class="ktv__text ktv__text--next">' + esc(state.lines[nxt].text) + "</span>";
        r2.classList.add("is-next");
        used[slot2] = true;
        hasContent = true;
      }
    }

    if (el.stageTrans) {
      var showTrans = !el.optTrans || el.optTrans.checked;
      var txt = activeTrans.join(" / ");
      el.stageTrans.textContent = txt || "\u00a0";
      el.stageTrans.hidden = !showTrans;
      el.stageTrans.classList.toggle("is-empty", !txt);
    }

    if (el.overlay) el.overlay.classList.toggle("is-idle", !hasContent);
    state.sweepRows = null;
    var curT = el.audio ? (el.audio.currentTime || 0) : 0;
    updateKaraokeSweep(curT, true);
    updateCountdown(curT);
  }

  /* ---------- 真实逐字时间轴检测与零延迟高斯缓冲卡拉OK扫色 ---------- */
  var SWEEP_FRACS = [-1, -0.67, -0.33, 0, 0.33, 0.67, 1];
  var SWEEP_WEIGHTS = [0.055, 0.125, 0.2, 0.24, 0.2, 0.125, 0.055];

  function hasExactWordTiming(ids) {
    if (!ids || ids.length !== 1) return false;
    var head = state.lines[ids[0]];
    if (!head || !head.words || !head.words.length) return false;
    var w0 = head.words[0];
    if (typeof w0.start !== "number") return false;
    return Math.abs(w0.start - (head.start || 0)) <= 1.2;
  }

  /* 没有逐字轴（words[]）的歌：只要这一句有明确起止，就按句内时间线性推进扫色，
     保证「渐进点亮」效果不丢（否则整句一下子全亮） */
  function hasSweepSource(ids) {
    if (!ids || ids.length !== 1) return false;
    var head = state.lines[ids[0]];
    if (!head) return false;
    if (hasExactWordTiming(ids)) return true;
    return (head.end || 0) > (head.start || 0) + 0.4;
  }

  function wordProgressAtOrLinear(line, t) {
    if (hasExactWordTiming([state.currentIds[0]])) return wordProgressAt(line, t);
    var s = line.start || 0;
    var e = line.end || (s + 3);
    if (t <= s) return 0;
    if (t >= e) return 1;
    return (t - s) / Math.max(0.3, e - s);
  }

  /* 按字符视觉宽度估算前缀占比（ASCII/空格 0.56/0.42，全角假名/汉字 1.0），避免中英混排跳变 */
  function charVisualRatio(text, charIdx) {
    if (!text) return 0;
    var len = text.length;
    var target = Math.max(0, Math.min(len, charIdx));
    var total = 0;
    var acc = 0;
    for (var i = 0; i < len; i++) {
      var code = text.charCodeAt(i);
      var w = (code < 128) ? (code === 32 ? 0.42 : 0.56) : 1.0;
      if (i < target) acc += w;
      total += w;
    }
    return total > 0 ? acc / total : 0;
  }

  /* 预处理单句连续扫色模型（每句只建一次，保证单调且自然桥接字间延音） */
  function buildSweepModel(line) {
    if (line._sweepModel) return line._sweepModel;
    var text = line.text || "";
    var words = line.words;
    if (!words || !words.length) return null;

    var segs = [];
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      var nxt = i + 1 < words.length ? words[i + 1] : null;
      var wStart = w.start;
      var wEnd = Math.max(wStart + 0.04, w.end);
      var r0 = charVisualRatio(text, w.from || 0);
      var toChar = w.to || 0;
      var segEnd = wEnd;

      if (nxt) {
        var gap = nxt.start - wEnd;
        var contiguous = (nxt.from || 0) <= toChar;
        if (gap >= 0) {
          /* 同词/连唱字间延音（无空格 <=0.85s，跨空格 <=0.45s）直接连续过渡到下一字起点，杜绝走走停停 */
          if ((contiguous && gap <= 0.85) || (!contiguous && gap <= 0.45)) {
            segEnd = nxt.start;
            toChar = nxt.from || toChar;
          } else {
            /* 真正的长换气停顿：确保当前字柔顺划过足够时长，不 30ms 瞬跳后僵住 */
            var minDur = contiguous ? 0.36 : 0.18;
            segEnd = Math.min(nxt.start - 0.04, Math.max(wEnd, wStart + minDur));
          }
        } else {
          segEnd = Math.max(wStart + 0.03, nxt.start);
        }
      } else {
        /* 句尾紧致收尾：短尾音延伸到 line.end（<=0.28s），长静音尾在尾音后 0.22s 内干脆收满，且不越过 line.end */
        var lineEnd = line.end || wEnd;
        var tail = lineEnd - wEnd;
        if (tail > 0 && tail <= 0.28) {
          segEnd = lineEnd;
        } else if (tail > 0.28) {
          segEnd = wEnd + 0.22;
        } else if (lineEnd > wStart + 0.06) {
          segEnd = lineEnd;
        } else {
          segEnd = Math.max(wStart + 0.06, wEnd);
        }
        toChar = text.length;
      }

      var r1 = charVisualRatio(text, toChar);
      if (segs.length) {
        var prevSeg = segs[segs.length - 1];
        if (wStart < prevSeg.end) wStart = prevSeg.end;
        if (segEnd < wStart + 0.02) segEnd = wStart + 0.02;
        if (r0 < prevSeg.r1) r0 = prevSeg.r1;
        if (r1 < r0) r1 = r0;
      }
      segs.push({ start: wStart, end: segEnd, r0: r0, r1: r1 });
    }

    var model = {
      segs: segs,
      start: segs[0].start,
      end: segs[segs.length - 1].end
    };
    line._sweepModel = model;
    return model;
  }

  function evalSweepRaw(model, t) {
    var segs = model.segs;
    if (t <= model.start) return 0;
    if (t >= model.end) return 1;
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      if (t < s.start) {
        var prev = i > 0 ? segs[i - 1] : null;
        if (prev && s.start > prev.end) {
          var gFrac = (t - prev.end) / (s.start - prev.end);
          return prev.r1 + (s.r0 - prev.r1) * gFrac;
        }
        return s.r0;
      }
      if (t <= s.end) {
        var span = Math.max(0.02, s.end - s.start);
        var frac = (t - s.start) / span;
        return s.r0 + (s.r1 - s.r0) * frac;
      }
    }
    return 1;
  }

  /* 零相位对称高斯缓冲核（±160ms 视窗，两端自适应收缩）：抹平字间变速棱角且紧扣快节奏零延迟 */
  function wordProgressAt(line, t) {
    var model = buildSweepModel(line);
    if (!model) return 0;
    if (t <= model.start) return 0;
    if (t >= model.end) return 1;

    var h = Math.min(0.16, t - model.start, model.end - t);
    if (h <= 0.004) return evalSweepRaw(model, t);

    var acc = 0;
    for (var k = 0; k < SWEEP_FRACS.length; k++) {
      acc += SWEEP_WEIGHTS[k] * evalSweepRaw(model, t + SWEEP_FRACS[k] * h);
    }
    return acc;
  }

  /* 亚帧平滑时钟：消除浏览器 audio.currentTime 每 30ms 才跳一次导致的肉眼微顿 */
  function smoothAudioTime() {
    var rawT = el.audio ? (el.audio.currentTime || 0) : 0;
    var now = performance.now();
    if (!state.playing || !el.audio || el.audio.paused) {
      state.clockAudioT = rawT;
      state.clockWallTs = now;
      return rawT;
    }
    if (state.clockAudioT == null || Math.abs(rawT - state.clockAudioT) > 0.0005) {
      state.clockAudioT = rawT;
      state.clockWallTs = now;
      return rawT;
    }
    var elapsed = Math.min(0.08, Math.max(0, (now - (state.clockWallTs || now)) / 1000));
    return state.clockAudioT + elapsed * (el.audio.playbackRate || 1);
  }

  function measureSweepRows(fillEl) {
    var cs = getComputedStyle(fillEl);
    var lh = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 24) * 1.65;
    return lh > 0 ? Math.max(1, Math.round(fillEl.offsetHeight / lh)) : 1;
  }

  /* 音频输出管线视觉前瞻（35ms）：抵消浏览器音频播放延迟与微去抖，保证声画严丝合缝不拖拍 */
  var VISUAL_LEAD = 0.035;

  function updateKaraokeSweep(t, immediate) {
    if (!el.overlay) return;
    var fillEl = el.overlay.querySelector(".ktv__row.is-current .ktv__text--fill");
    if (!fillEl || !hasSweepSource(state.currentIds)) return;

    var lineId = state.currentIds[0];
    var head = state.lines[lineId];
    var evalT = state.playing ? (t + VISUAL_LEAD) : t;
    /* 暂停且停在句首预览时显示完整清晰高亮，播放后按精确逐字时间戳丝滑缓冲扫色 */
    var rawP = (!state.playing && t <= (head.start || 0) + 0.05) ? 1 : wordProgressAtOrLinear(head, evalT);

    var now = performance.now();
    if (immediate || !state.playing || state.sweepLineId !== lineId || typeof state.sweepVisualP !== "number") {
      state.sweepLineId = lineId;
      state.sweepVisualP = rawP;
      state.sweepRows = measureSweepRows(fillEl);
    } else {
      if (!state.sweepRows) state.sweepRows = measureSweepRows(fillEl);
      /* 仅做 ~24ms 超轻去抖（主缓冲已由零相位高斯核无延迟完成），不引入滞后拖尾 */
      var dt = Math.min(0.05, Math.max(0.001, (now - (state.sweepLastTs || now)) / 1000));
      var alpha = 1 - Math.exp(-dt * 42.0);
      if (rawP < state.sweepVisualP - 0.12) {
        state.sweepVisualP = rawP;
      } else {
        var nextP = state.sweepVisualP + (rawP - state.sweepVisualP) * alpha;
        state.sweepVisualP = Math.max(state.sweepVisualP, nextP);
      }
    }
    state.sweepLastTs = now;

    var p = Math.max(0, Math.min(1, state.sweepVisualP));
    var rows = state.sweepRows || 1;

    /* 卡面跟随「此刻正在唱的那一段」：
       播放中按扫色进度切段；暂停预览（整句一次显示完）时把这一句所有演唱者都点亮 */
    var curLine = state.currentIds && state.currentIds.length ? state.lines[state.currentIds[0]] : null;
    if (curLine && lineHasMixedSegments(curLine)) {
      if (state.playing) {
        applyActiveCasters(segmentPidsAt(curLine, p));
      } else {
        var allPids = [];
        (curLine.segments || []).forEach(function (seg) {
          (seg.performerIds || []).forEach(function (pid) { allPids.push(pid); });
        });
        applyActiveCasters(allPids);
      }
    }

    if (rows <= 1) {
      fillEl.style.clipPath = "";
      if (p <= 0.001) {
        fillEl.style.webkitMaskImage = "linear-gradient(90deg, transparent 0%, transparent 100%)";
        fillEl.style.maskImage = "linear-gradient(90deg, transparent 0%, transparent 100%)";
      } else if (p >= 0.996) {
        fillEl.style.webkitMaskImage = "none";
        fillEl.style.maskImage = "none";
      } else {
        /* 居中 6% 液态羽化前沿：50% 透光中线精确对准 p，起止无突兀跳现 */
        var FEATHER = 6.0;
        var solid = (p * (100 + FEATHER) - FEATHER).toFixed(2);
        var fade = (p * (100 + FEATHER)).toFixed(2);
        var mask = "linear-gradient(90deg, #000 " + solid + "%, transparent " + fade + "%)";
        fillEl.style.webkitMaskImage = mask;
        fillEl.style.maskImage = mask;
      }
    } else {
      fillEl.style.webkitMaskImage = "";
      fillEl.style.maskImage = "";
      if (p <= 0.001) {
        fillEl.style.clipPath = "inset(0 100% 0 0)";
      } else if (p >= 0.996) {
        fillEl.style.clipPath = "none";
      } else {
        var scaled = p * rows;
        var rIdx = Math.min(rows - 1, Math.floor(scaled));
        var rProg = ((scaled - rIdx) * 100).toFixed(2);
        var y0 = ((rIdx / rows) * 100).toFixed(2);
        var y1 = (((rIdx + 1) / rows) * 100).toFixed(2);
        fillEl.style.clipPath =
          "polygon(0 0, 100% 0, 100% " + y0 + "%, " +
          rProg + "% " + y0 + "%, " +
          rProg + "% " + y1 + "%, 0 " + y1 + "%)";
      }
    }
  }

  /* ---------- 真实 KTV 4 拍起唱倒数圆点（植树问题对齐：提前准备 → 4 拍依次灭灯 → 末灯灭后等满 1 拍正好开唱） ---------- */
  function hideCountdown() {
    if (!el.countdown) return;
    el.countdown.classList.remove("is-visible");
    state.cdKey = "";
    state.cdLine = -1;
    state.cdStep = -1;
  }

  function updateCountdown(t) {
    if (!el.countdown) return;
    var lines = state.lines;
    if (!lines.length) {
      hideCountdown();
      return;
    }

    var BEAT = beatSecOf();
    var READY_WIN = BEAT * 5.0;
    var COUNT_WIN = BEAT * 4.0;
    var nowT = state.playing ? (t + VISUAL_LEAD) : t;

    /* 找下一句尚未真正发声的歌词（允许在 line.start 到 words[0].start 的微小起唱前隙保持显示） */
    var nxt = -1;
    for (var i = 0; i < lines.length; i++) {
      if (vocalStartOf(lines[i]) > nowT) { nxt = i; break; }
    }
    if (nxt < 0) {
      hideCountdown();
      return;
    }

    /* 若前一句仍在演唱中，绝不提前冒出倒数圆点 */
    if (state.currentIds && state.currentIds.length && state.currentIds.indexOf(nxt) < 0) {
      hideCountdown();
      return;
    }

    var targetT = vocalStartOf(lines[nxt]);
    var prevEnd = nxt > 0 ? (lines[nxt - 1].end || lines[nxt - 1].start || 0) : 0;
    var gap = nxt === 0 ? targetT : (targetT - prevEnd);
    var rem = targetT - nowT;

    if (rem <= 0 || rem > READY_WIN || gap < Math.max(2.2, BEAT * 4.2) || (nxt > 0 && nowT < prevEnd + 0.12)) {
      hideCountdown();
      return;
    }

    /* 植树问题精确映射：
     * (4B, 5B] -> step 0 (准备: ● ● ● ●, 4 颗全亮待命)
     * (3B, 4B] -> step 1 (第 1 拍: 灭第 4 颗 → ● ● ● ○)
     * (2B, 3B] -> step 2 (第 2 拍: 灭第 3 颗 → ● ● ○ ○)
     * (1B, 2B] -> step 3 (第 3 拍: 灭第 2 颗 → ● ○ ○ ○)
     * (0,  1B] -> step 4 (第 4 拍: 灭第 1 颗 → ○ ○ ○ ○, 等满最后 1 拍正好开唱！)
     */
    var beatStep = 0;
    if (rem <= COUNT_WIN) {
      beatStep = Math.min(4, Math.max(1, 5 - Math.ceil(rem / BEAT)));
    }
    var litCount = 4 - beatStep;

    var singers = lineSingers(lines[nxt]);
    var cdColor = singers.length ? singers[0].color : "#f4785f";

    el.countdown.style.setProperty("--cd-c", cdColor);
    el.countdown.classList.toggle("is-right", nxt % 2 === 1);
    el.countdown.classList.add("is-visible");

    var cdKey = nxt + ":" + beatStep;
    if (cdKey === state.cdKey) return;
    var steppedForward = state.cdLine === nxt && beatStep > state.cdStep;
    state.cdKey = cdKey;
    state.cdLine = nxt;
    state.cdStep = beatStep;

    var dots = el.countdown.querySelectorAll(".ktv__beat");
    var dropIdx = beatStep >= 1 ? (4 - beatStep) : -1;
    for (var d = 0; d < dots.length; d++) {
      var dot = dots[d];
      var lit = d < litCount;
      dot.classList.toggle("is-lit", lit);
      dot.classList.toggle("is-lead", beatStep > 0 && d === litCount - 1);
      if (d === dropIdx && (steppedForward || state.playing)) {
        dot.classList.remove("is-dropping");
        void dot.offsetWidth;
        dot.classList.add("is-dropping");
      } else if (lit || d !== dropIdx) {
        dot.classList.remove("is-dropping");
      }
    }
  }

  /* ---------- 播放控制、进度拖动与音量 ---------- */
  function durationOf() {
    return el.audio.duration || (state.lyrics && state.lyrics.duration) || 0;
  }

  function updateProgressUI(t) {
    var d = durationOf();
    var pct = d ? Math.min(100, Math.max(0, (t / d) * 100)) : 0;
    if (el.fill) el.fill.style.width = pct.toFixed(2) + "%";
    if (el.time) el.time.textContent = fmt(t) + " / " + fmt(d);
    if (el.bar) el.bar.setAttribute("aria-valuenow", String(Math.round(pct)));
    if (el.introMark && d && state.introSkip > 0) {
      el.introMark.style.width = Math.min(100, (state.introSkip / d) * 100).toFixed(2) + "%";
    }
  }

  function tick() {
    if (!state.playing) return;
    var t = smoothAudioTime();
    var g = groupAt(t + VISUAL_LEAD);
    setCurrent(g.ids, g.next);
    updateKaraokeSweep(t, false);
    updateCountdown(t);
    if (!state.dragging) updateProgressUI(t);
    requestAnimationFrame(tick);
  }

  function setPlaying(on) {
    state.playing = on;
    el.toggle.setAttribute("aria-pressed", on ? "true" : "false");
    el.toggle.querySelector(".ktv__play-text").textContent = on ? "暂停" : "播放";
    var use = el.toggle.querySelector("use");
    if (use) use.setAttribute("href", on ? "#i-pause" : "#i-play");
    if (on) {
      /* 播放 KTV 时自动暂停站内左下角背景音乐，避免双音轨打架 */
      if (window.HHPlayer && typeof window.HHPlayer.pause === "function") {
        window.HHPlayer.pause();
      }
      state.clockAudioT = el.audio.currentTime || 0;
      state.clockWallTs = performance.now();
      state.sweepLastTs = state.clockWallTs;
      var p = el.audio.play();
      if (p && p.catch) p.catch(function () { setPlaying(false); });
      requestAnimationFrame(tick);
    } else {
      el.audio.pause();
    }
  }

  function timeFromPointer(clientX) {
    var rect = el.bar.getBoundingClientRect();
    var d = durationOf();
    if (!d || !rect.width) return 0;
    var ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return ratio * d;
  }

  function seekTo(clientX) {
    var d = durationOf();
    if (!d) return;
    var target = Math.max(state.introSkip, timeFromPointer(clientX));
    el.audio.currentTime = target;
    state.clockAudioT = target;
    state.clockWallTs = performance.now();
    updateProgressUI(target);
    var g2 = groupAt(target);
    setCurrent(g2.ids, g2.next);
    updateKaraokeSweep(target, true);
    updateCountdown(target);
  }

  function applyIntroSkip() {
    var s = state.introSkip || 0;
    if (s && el.audio.currentTime < s) {
      el.audio.currentTime = s;
      var gs = groupAt(s);
      setCurrent(gs.ids, gs.next);
    }
    var curT = el.audio.currentTime || 0;
    state.clockAudioT = curT;
    state.clockWallTs = performance.now();
    updateProgressUI(curT);
    updateKaraokeSweep(curT, true);
    updateCountdown(curT);
  }

  function syncVolumeUI() {
    if (!el.muteBtn || !el.volRange) return;
    var muted = el.audio.muted || el.audio.volume === 0;
    var use = el.muteBtn.querySelector("use");
    if (use) use.setAttribute("href", muted ? "#i-mute" : "#i-volume");
    el.muteBtn.setAttribute("aria-label", muted ? "取消静音" : "静音");
    el.volRange.value = String(muted ? 0 : Math.round(el.audio.volume * 100));
  }

  function initVolume() {
    try {
      var saved = parseFloat(localStorage.getItem("hh-ktv-vol"));
      if (isFinite(saved) && saved >= 0 && saved <= 1) {
        el.audio.volume = saved;
        state.prevVol = saved || 0.85;
      }
    } catch (e) { /* ignore */ }
    syncVolumeUI();

    if (el.volRange) {
      el.volRange.addEventListener("input", function () {
        var v = Math.min(1, Math.max(0, Number(el.volRange.value) / 100));
        el.audio.volume = v;
        el.audio.muted = v === 0;
        if (v > 0) state.prevVol = v;
        try { localStorage.setItem("hh-ktv-vol", String(v)); } catch (e) { /* ignore */ }
        syncVolumeUI();
      });
    }
    if (el.muteBtn) {
      el.muteBtn.addEventListener("click", function () {
        if (el.audio.muted || el.audio.volume === 0) {
          el.audio.muted = false;
          el.audio.volume = state.prevVol > 0 ? state.prevVol : 0.85;
        } else {
          state.prevVol = el.audio.volume;
          el.audio.muted = true;
        }
        syncVolumeUI();
      });
    }
  }

  /* ---------- 演唱者图例与歌词列表 ---------- */
  function lineCharacters(line) {
    var seen = {};
    var out = [];
    (line.segments || []).forEach(function (seg) {
      (seg.performerIds || []).forEach(function (pid) {
        var cid = performerChar(pid);
        if (cid == null || seen[cid] || !CHARACTERS[cid]) return;
        seen[cid] = 1;
        out.push(cid);
      });
    });
    return out;
  }

  function avatarNode(cid) {
    var ch = CHARACTERS[cid];
    var img = document.createElement("img");
    img.src = "assets/img/avatars/" + ch.slug + ".png";
    img.alt = ch.cn;
    img.width = 30;
    img.height = 30;
    img.loading = "lazy";
    img.style.setProperty("--c", ch.color);
    return img;
  }

  function applySingerFilter() {
    var cid = state.filterCid;
    state.items.forEach(function (li, i) {
      if (cid == null) {
        li.classList.remove("is-dimmed", "is-highlighted");
        return;
      }
      var chars = lineCharacters(state.lines[i]);
      var hit = chars.indexOf(cid) >= 0;
      li.classList.toggle("is-highlighted", hit);
      li.classList.toggle("is-dimmed", !hit);
    });
    if (el.legend) {
      Array.prototype.forEach.call(el.legend.querySelectorAll(".ktv-singer-chip"), function (btn) {
        btn.classList.toggle("is-filter", String(cid) === btn.getAttribute("data-cid"));
      });
    }
  }

  function buildLegend() {
    if (!el.legend) return;
    var performers = (state.lyrics && state.lyrics.performers) || [];
    el.legend.innerHTML = "";
    var known = performers.filter(function (p) { return p.characterId != null && CHARACTERS[p.characterId]; });
    if (!known.length) return;

    var label = document.createElement("span");
    label.className = "ktv__legend-label";
    label.textContent = "演唱者";
    el.legend.appendChild(label);

    known.forEach(function (p) {
      var ch = CHARACTERS[p.characterId];
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ktv-singer-chip";
      btn.setAttribute("data-cid", String(p.characterId));
      btn.setAttribute("title", "点击筛选 " + ch.cn + " 演唱的句子");
      btn.style.setProperty("--c", ch.color);
      btn.innerHTML = '<img src="assets/img/avatars/' + esc(ch.slug) + '.png" alt="" width="20" height="20"><span>' + esc(ch.cn) + "</span>";
      btn.addEventListener("click", function () {
        state.filterCid = state.filterCid === p.characterId ? null : p.characterId;
        applySingerFilter();
      });
      el.legend.appendChild(btn);
    });
  }

  function buildLyrics() {
    el.lyrics.innerHTML = "";
    state.items = [];
    state.lines.forEach(function (line, i) {
      var li = document.createElement("li");
      li.className = "ktv-line";
      li.setAttribute("data-i", i);

      var chars = lineCharacters(line);
      if (chars.length) {
        li.style.setProperty("--line-c", colorOf(chars[0]));
      }

      var avatars = document.createElement("div");
      avatars.className = "ktv-line__avatars";
      chars.forEach(function (cid) {
        avatars.appendChild(avatarNode(cid));
      });

      var body = document.createElement("div");
      body.className = "ktv-line__body";

      var jp = document.createElement("p");
      jp.className = "ktv-line__jp";
      jp.innerHTML = renderLine(line);
      body.appendChild(jp);

      if (line.translation) {
        var tr = document.createElement("p");
        tr.className = "ktv-line__tr";
        tr.textContent = line.translation;
        body.appendChild(tr);
      }
      if (line.romaji) {
        var rm = document.createElement("p");
        rm.className = "ktv-line__rm";
        rm.textContent = line.romaji;
        body.appendChild(rm);
      }

      var tm = document.createElement("span");
      tm.className = "ktv-line__time";
      tm.textContent = fmt(line.start);

      li.appendChild(avatars);
      li.appendChild(body);
      li.appendChild(tm);

      li.addEventListener("click", function () {
        state.manualScrollUntil = 0;
        var targetT = Math.max(state.introSkip || 0, state.playing ? Math.max(0, line.start - 0.12) : line.start);
        el.audio.currentTime = targetT;
        updateProgressUI(targetT);
        var gi = groupAt(line.start + 0.02);
        setCurrent(gi.ids, gi.next);
        updateKaraokeSweep(targetT, true);
        updateCountdown(targetT);
      });

      li.addEventListener("dblclick", function () {
        state.manualScrollUntil = 0;
        var targetT = Math.max(state.introSkip || 0, Math.max(0, line.start - 0.12));
        el.audio.currentTime = targetT;
        updateProgressUI(targetT);
        var gi = groupAt(line.start + 0.02);
        setCurrent(gi.ids, gi.next);
        if (!state.playing) setPlaying(true);
      });

      el.lyrics.appendChild(li);
      state.items.push(li);
    });
  }

  /* ---------- 选项开关与偏好保存 ---------- */
  function loadTogglePrefs() {
    try {
      var raw = localStorage.getItem("hh-ktv-opts");
      if (!raw) return;
      var saved = JSON.parse(raw);
      if (typeof saved.ruby === "boolean" && el.optRuby) el.optRuby.checked = saved.ruby;
      if (typeof saved.trans === "boolean" && el.optTrans) el.optTrans.checked = saved.trans;
      if (typeof saved.romaji === "boolean" && el.optRomaji) el.optRomaji.checked = saved.romaji;
    } catch (e) { /* ignore */ }
  }

  function applyToggles() {
    var rubyOn = !el.optRuby || el.optRuby.checked;
    var transOn = !el.optTrans || el.optTrans.checked;
    var romajiOn = !!(el.optRomaji && el.optRomaji.checked);

    root.classList.toggle("no-ruby", !rubyOn);
    el.lyrics.classList.toggle("no-ruby", !rubyOn);
    el.lyrics.classList.toggle("no-trans", !transOn);
    el.lyrics.classList.toggle("no-romaji", !romajiOn);
    state.sweepRows = null;

    if (el.stageTrans) {
      el.stageTrans.hidden = !transOn;
    }

    try {
      localStorage.setItem("hh-ktv-opts", JSON.stringify({
        ruby: rubyOn,
        trans: transOn,
        romaji: romajiOn
      }));
    } catch (e) { /* ignore */ }
  }

  /* ---------- 上一首 / 下一首 & 快速切歌抽屉 ---------- */
  function bindTrackNav(songs, currentId) {
    if (!songs || !songs.length) return;
    var idx = -1;
    for (var i = 0; i < songs.length; i++) {
      if (String(songs[i].id) === String(currentId)) { idx = i; break; }
    }
    var prev = idx > 0 ? songs[idx - 1] : songs[songs.length - 1];
    var next = idx >= 0 && idx < songs.length - 1 ? songs[idx + 1] : songs[0];

    function wire(node, target, prefix) {
      if (!node) return;
      if (!target || String(target.id) === String(currentId)) {
        node.setAttribute("aria-disabled", "true");
        node.removeAttribute("href");
        return;
      }
      node.href = "ktv.html?id=" + encodeURIComponent(target.id);
      node.title = prefix + "：" + target.title;
      node.setAttribute("aria-label", prefix + "：" + target.title);
      node.removeAttribute("aria-disabled");
    }

    wire(el.prevSong, prev, "上一首");
    wire(el.nextSong, next, "下一首");
    wire(el.prevTrack, prev, "上一首");
    wire(el.nextTrack, next, "下一首");
  }

  function renderDrawerList(keyword) {
    if (!el.drawerList) return;
    var kw = (keyword || "").trim().toLowerCase();
    var currentId = state.song ? String(state.song.id) : "";
    var matches = state.songs.filter(function (s) {
      if (!kw) return true;
      return (
        String(s.id).indexOf(kw) >= 0 ||
        (s.title || "").toLowerCase().indexOf(kw) >= 0 ||
        (s.composer || "").toLowerCase().indexOf(kw) >= 0
      );
    });

    if (el.drawerCount) {
      el.drawerCount.textContent = kw
        ? "找到 " + matches.length + " 首"
        : "共 " + state.songs.length + " 首";
    }

    var slice = matches.slice(0, 120);
    el.drawerList.innerHTML = slice.map(function (s) {
      var active = String(s.id) === currentId ? " is-active" : "";
      return (
        '<a class="ktv-drawer__item' + active + '" href="ktv.html?id=' + encodeURIComponent(s.id) + '">' +
        '<img src="' + esc(s.jacket || "") + '" alt="" width="44" height="44" loading="lazy" decoding="async" onerror="this.style.visibility=\'hidden\'">' +
        '<span class="ktv-drawer__meta"><b>' + esc(s.title) + "</b><span>#" + esc(s.id) +
        (s.composer ? " · " + esc(s.composer) : "") + "</span></span></a>"
      );
    }).join("") || '<p class="ktv__empty">没有找到匹配的歌曲</p>';

    if (matches.length > slice.length) {
      var hint = document.createElement("p");
      hint.className = "ktv__empty";
      hint.style.padding = "1rem";
      hint.textContent = "仅展示前 " + slice.length + " 首，请输入关键词精确查找，或回歌曲一览挑。";
      el.drawerList.appendChild(hint);
    }
  }

  function setDrawerOpen(open) {
    if (!el.drawer || !el.drawerBackdrop) return;
    el.drawer.classList.toggle("is-open", open);
    el.drawerBackdrop.classList.toggle("is-open", open);
    el.drawer.setAttribute("aria-hidden", open ? "false" : "true");
    if (open) {
      if (!state.drawerRendered) {
        renderDrawerList("");
        state.drawerRendered = true;
      }
      setTimeout(function () {
        if (el.drawerSearch) el.drawerSearch.focus();
      }, 60);
    }
  }

  /* ---------- 渲染头部徽章与版本信息 ---------- */
  function renderHeader(song) {
    if (el.title) el.title.textContent = song.title || "未知曲目";
    if (el.crumbTitle) el.crumbTitle.textContent = song.title || "KTV 歌词";
    document.title = (song.title ? song.title + " · " : "") + "KTV 歌词 · 花花Bot";

    var verLabel = "セカイver. / 「世界」ver.";
    var verClass = "ktv__badge--sekai";
    var verShort = "セカイver.";
    if (song.vocalType === "original_song") {
      verLabel = "バーチャル・シンガーver. / 原唱版";
      verClass = "ktv__badge--vs";
      verShort = "VS ver.";
    } else if (song.vocalType === "another_vocal") {
      verLabel = "アナザーボーカルver.";
      verClass = "";
      verShort = "Another ver.";
    }

    if (el.sub) {
      el.sub.textContent = [song.composer, verLabel].filter(Boolean).join(" · ");
    }

    if (el.badges) {
      var chips = [];
      chips.push('<span class="ktv__badge ' + verClass + '">' + esc(verShort) + "</span>");
      if (song.unit && UNITS[song.unit]) {
        var u = UNITS[song.unit];
        chips.push('<span class="ktv__badge ktv__badge--unit" style="--unit-c:' + u.color + '"><i></i>' + esc(u.label) + "</span>");
      }
      if (song.bpm) {
        chips.push('<span class="ktv__badge" title="官方谱面节拍（起唱倒数圆点已同步此速度）">' + esc(song.bpm) + " BPM</span>");
      }
      if (song.segFallback) {
        chips.push('<span class="ktv__badge ktv__badge--fallback" title="上游暂无逐句分唱标注，当前按世界版全员合唱着色">全员合唱兜底</span>');
      }
      el.badges.innerHTML = chips.join("");
    }

    if (el.jacket && song.jacket) {
      el.jacket.src = song.jacket;
      el.jacket.alt = (song.title || "歌曲") + " 曲绘";
      el.jacket.addEventListener("error", function () {
        el.jacket.style.display = "none";
        if (el.jacketFallback) el.jacketFallback.hidden = false;
      });
      el.jacket.addEventListener("load", function () {
        el.jacket.style.display = "block";
        if (el.jacketFallback) el.jacketFallback.hidden = true;
      });
      if (el.backdrop) {
        el.backdrop.style.backgroundImage = 'url("' + song.jacket.replace(/"/g, "") + '")';
      }
    } else if (el.jacketFallback) {
      if (el.jacket) el.jacket.style.display = "none";
      el.jacketFallback.hidden = false;
    }
  }

  /* ---------- 启动 ---------- */
  function boot() {
    loadTogglePrefs();
    initVolume();

    var params = new URLSearchParams(location.search);
    var id = params.get("id") || root.getAttribute("data-song") || "550";

    Promise.all([
      getJSON("assets/data/ktv-index.json").catch(function () { return null; }),
      getJSON("assets/data/music.json").catch(function () { return null; }),
      getJSON("assets/data/ktv/" + id + ".json").catch(function () { return null; }),
      getJSON("assets/data/ktv-cards.json").catch(function () { return {}; }),
      getJSON("assets/data/ktv-colors.json").catch(function () { return null; })
    ]).then(function (res) {
      var index = res[0];
      var music = res[1];
      var lyrics = res[2];
      state.cards = res[3] || {};

      var colors = res[4];
      if (colors) {
        Object.keys(colors).forEach(function (cid) {
          var base = CHARACTERS[cid] || {};
          CHARACTERS[cid] = {
            slug: colors[cid].slug || base.slug,
            cn: colors[cid].name || base.cn,
            color: colors[cid].color || base.color
          };
        });
      }

      var allSongs = (index && index.songs) || (music && music.songs) || [];
      /* 上一首/下一首/快速换歌抽屉仅纳入有歌词的 KTV 曲目，跳过 14 首无词纯音乐 */
      /* 上一首/下一首/快速换歌只用「有歌词」的曲目：跳过纯音乐与歌词待补的曲子 */
      state.songs = allSongs.filter(function (s) { return !s.noLyrics && !s.pendingLyrics; }).sort(function (a, b) { return Number(a.id) - Number(b.id); });

      Array.prototype.forEach.call(document.querySelectorAll("[data-ktv-count]"), function (n) {
        n.textContent = String(state.songs.length || 94);
      });

      var song = null;
      if (index && index.songs) {
        song = index.songs.filter(function (s) { return String(s.id) === String(id); })[0];
      }
      if (!song && music && music.songs) {
        song = music.songs.filter(function (s) { return String(s.id) === String(id); })[0];
      }
      if (!song) song = { id: id, title: "未知曲目", composer: "" };

      state.song = song;
      state.introSkip = typeof song.introSkip === "number" ? song.introSkip : INTRO_SKIP;

      renderHeader(song);
      bindTrackNav(state.songs, id);
      if (song.audio) el.audio.src = song.audio;

      if (!lyrics) {
        el.cast.innerHTML = "";
        el.lyrics.innerHTML = '<li class="ktv__empty">这首歌还没有 KTV 歌词数据，回歌曲一览换一首吧。</li>';
        return;
      }

      state.lyrics = lyrics;
      state.lines = (lyrics.lines || []).slice().sort(function (a, b) { return a.start - b.start; });

      /* 若前奏跳过点离首句开唱不足 4.75 拍，略微前移留出完整的「准备 + 4 拍倒数 + 末拍留白」空间 */
      if (state.introSkip > 0 && state.lines.length) {
        var firstVocal = vocalStartOf(state.lines[0]);
        var needLead = Math.max(1.5, beatSecOf() * 4.75);
        var maxSkip = Math.max(0, Number((firstVocal - needLead).toFixed(2)));
        if (state.introSkip > maxSkip) state.introSkip = maxSkip;
      }

      buildCast();
      buildLegend();
      buildLyrics();
      applyToggles();
      setCurrent([], 0);

      el.audio.addEventListener("loadedmetadata", applyIntroSkip);
      el.audio.addEventListener("canplay", applyIntroSkip);
      el.audio.addEventListener("durationchange", applyIntroSkip);
      el.audio.addEventListener("play", applyIntroSkip);
      el.audio.addEventListener("ended", function () { setPlaying(false); });
      applyIntroSkip();
      setTimeout(applyIntroSkip, 400);
      setTimeout(applyIntroSkip, 1500);
    }).catch(function (err) {
      el.lyrics.innerHTML = '<li class="ktv__empty">歌词加载失败：' + esc(err.message) + "</li>";
    });

    /* 鼠标悬停在卡面区时锁住布局宽度，防换人唱时「换卡」按钮跑位；移开后平滑跟进 */
    if (el.cast) {
      el.cast.addEventListener("pointerenter", function (e) {
        if (e.pointerType !== "touch") lockCastLayout();
      });
      el.cast.addEventListener("pointerleave", function () {
        unlockCastLayout();
      });
    }

    /* 播放按钮 */
    if (el.toggle) {
      el.toggle.addEventListener("click", function () { setPlaying(!state.playing); });
    }

    /* 可拖动进度条 + 悬浮时间预览 */
    if (el.bar) {
      el.bar.addEventListener("pointermove", function (e) {
        var d = durationOf();
        if (!d) return;
        var rect = el.bar.getBoundingClientRect();
        var ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
        if (el.hoverTip) {
          el.hoverTip.style.left = (ratio * 100).toFixed(2) + "%";
          el.hoverTip.textContent = fmt(Math.max(state.introSkip, ratio * d));
        }
        if (state.dragging) {
          seekTo(e.clientX);
        }
      });

      el.bar.addEventListener("pointerdown", function (e) {
        state.dragging = true;
        el.bar.classList.add("is-dragging");
        if (el.bar.setPointerCapture) el.bar.setPointerCapture(e.pointerId);
        seekTo(e.clientX);
      });

      var endDrag = function (e) {
        if (!state.dragging) return;
        state.dragging = false;
        el.bar.classList.remove("is-dragging");
        seekTo(e.clientX);
      };
      el.bar.addEventListener("pointerup", endDrag);
      el.bar.addEventListener("pointercancel", endDrag);

      el.bar.addEventListener("keydown", function (e) {
        var d = durationOf();
        if (!d) return;
        if (e.key === "ArrowRight") {
          e.preventDefault();
          el.audio.currentTime = Math.min(d, Math.max(state.introSkip, el.audio.currentTime + 5));
          updateProgressUI(el.audio.currentTime);
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          el.audio.currentTime = Math.max(state.introSkip, el.audio.currentTime - 5);
          updateProgressUI(el.audio.currentTime);
        }
      });
    }

    /* 歌词手动滚动暂缓自动跟随 */
    if (el.lyrics) {
      var pauseFollow = function () {
        if (!state.playing) return;
        state.manualScrollUntil = Date.now() + 4500;
        if (el.recenter) el.recenter.hidden = false;
      };
      el.lyrics.addEventListener("wheel", pauseFollow, { passive: true });
      el.lyrics.addEventListener("touchstart", pauseFollow, { passive: true });
    }

    if (el.recenter) {
      el.recenter.addEventListener("click", function () {
        state.manualScrollUntil = 0;
        scrollToCurrentLine(true);
      });
    }

    /* 开关 */
    [el.optRuby, el.optTrans, el.optRomaji].forEach(function (box) {
      if (box) box.addEventListener("change", applyToggles);
    });

    /* 快速切歌抽屉 */
    if (el.openDrawer) {
      el.openDrawer.addEventListener("click", function () { setDrawerOpen(true); });
    }
    if (el.drawerClose) {
      el.drawerClose.addEventListener("click", function () { setDrawerOpen(false); });
    }
    if (el.drawerBackdrop) {
      el.drawerBackdrop.addEventListener("click", function () { setDrawerOpen(false); });
    }
    if (el.drawerSearch) {
      el.drawerSearch.addEventListener("input", function () {
        renderDrawerList(el.drawerSearch.value);
      });
    }
    if (el.drawerRandom) {
      el.drawerRandom.addEventListener("click", function () {
        if (!state.songs.length) return;
        var pick = state.songs[Math.floor(Math.random() * state.songs.length)];
        location.href = "ktv.html?id=" + encodeURIComponent(pick.id);
      });
    }

    /* 视口尺寸变化时重算卡拉OK换行行数 */
    window.addEventListener("resize", function () {
      state.sweepRows = null;
    });

    /* 全局键盘：Space 播放/暂停，Escape 关闭抽屉 */
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        return;
      }
      if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
      if (e.code === "Space" && (root.contains(document.activeElement) || document.activeElement === document.body)) {
        e.preventDefault();
        setPlaying(!state.playing);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
