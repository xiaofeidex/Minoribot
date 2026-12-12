/* ============================================================
   KTV 歌词页 · 单曲试做版
   - 歌词：assets/data/ktv/<musicId>.json（来自 unipjsk / sekai-lyrics）
   - 卡面：assets/data/ktv-cards.json 里登记的 member_cutout
   - 音频：music.json 里的 audio（assets-esa 外链）
   ============================================================ */
(function () {
  "use strict";

  var root = document.getElementById("ktv");
  if (!root) return;

  /* 角色：中文名 + 官方形象色（HEX 取自官方配色表）
     实乃里 #FFCDAC 桃橙 / 遥 #99CDFF / 爱莉 #FFA9CC / 雫 #9AEEDE / 铃 #FFCC11 */
  var CHARACTERS = {
    5: { slug: "minori", cn: "实乃里", color: "#ffcdac" },
    6: { slug: "haruka", cn: "遥", color: "#99cdff" },
    7: { slug: "airi", cn: "爱莉", color: "#ffa9cc" },
    8: { slug: "shizuku", cn: "雫", color: "#9aeede" },
    22: { slug: "rin", cn: "铃", color: "#ffcc11" }
  };

  var CUTOUT = "https://assets-esa.unipjsk.com/startapp/character/member_cutout/";

  /* 音源开头有一段空白静音（本曲约 7.6 秒），播放时自动跳过 */
  var INTRO_SKIP = 7.6;

  var el = {
    jacket: document.getElementById("ktv-jacket"),
    title: document.getElementById("ktv-title"),
    sub: document.getElementById("ktv-sub"),
    cast: document.getElementById("ktv-cast"),
    overlay: document.getElementById("ktv-overlay"),
    rowTop: document.getElementById("ktv-row-top"),
    rowBottom: document.getElementById("ktv-row-bottom"),
    toggle: document.getElementById("ktv-toggle"),
    bar: document.getElementById("ktv-bar"),
    fill: document.getElementById("ktv-fill"),
    time: document.getElementById("ktv-time"),
    lyrics: document.getElementById("ktv-lyrics"),
    audio: document.getElementById("ktv-audio"),
    optRuby: document.getElementById("ktv-opt-ruby"),
    optTrans: document.getElementById("ktv-opt-trans"),
    optRomaji: document.getElementById("ktv-opt-romaji")
  };

  var state = {
    song: null,
    lyrics: null,
    cards: {},
    lines: [],
    items: [],
    current: -1,
    next: -2,
    introSkip: 7.6,
    playing: false
  };

  /* ---------- 工具 ---------- */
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
      if (!r.ok) throw new Error(url + " → " + r.status);
      return r.json();
    });
  }

  /* ---------- 渲染：带注音的一段文字 ---------- */
  function renderRange(text, start, end, rubies) {
    var out = "";
    var i = start;
    while (i < end) {
      var r = null;
      if (rubies) {
        for (var k = 0; k < rubies.length; k++) {
          if (rubies[k].from === i && rubies[k].to <= end) { r = rubies[k]; break; }
        }
      }
      if (r) {
        out += "<ruby>" + esc(text.slice(i, r.to)) + "<rt>" + esc(r.reading) + "</rt></ruby>";
        i = r.to;
      } else {
        out += esc(text.charAt(i));
        i += 1;
      }
    }
    return out;
  }

  /* 一个 segment → HTML
     - 单人：整段一个颜色
     - 多人（合唱同一句）：按词拆开，依次分给各演唱者，
       像「yeah yeah yeah yeah」四个 yeah 四个颜色 */
  function renderSegment(line, seg, start, end, rubies) {
    var pids = seg.performerIds || [];

    function wrap(cid, inner, extraClass) {
      if (!cid) return '<span class="ktv-seg' + (extraClass || "") + '">' + inner + "</span>";
      return '<span class="ktv-seg' + (extraClass || "") + '" data-c="' + cid +
        '" style="--c:' + colorOf(cid) + ";--ct:" + textColorOf(cid) +
        ";--co:" + overlayColorOf(cid) + '">' + inner + "</span>";
    }

    function span(cid, s, e) {
      return wrap(cid, renderRange(line.text, s, e, rubies), "");
    }

    /* 单字分色：日文没有空格，一个 segment 对多人时按「字」轮流上色，
       注音组（ruby）算一个字，整组同色，免得一个词的注音和汉字颜色不一样 */
    function byCharacters(pids) {
      var html = "";
      var i = start;
      var unit = 0;
      while (i < end) {
        var r = null;
        for (var k = 0; k < rubies.length; k++) {
          if (rubies[k].from === i && rubies[k].to <= end) { r = rubies[k]; break; }
        }
        var next = r ? r.to : i + 1;
        var cid = performerChar(pids[unit % pids.length]);
        var inner = r
          ? "<ruby>" + esc(line.text.slice(i, r.to)) + "<rt>" + esc(r.reading) + "</rt></ruby>"
          : esc(line.text.charAt(i));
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

    /* 括号里的内容算一个词，避免 "(oh" 和 "yeah)" 被涂成两种颜色 */
    var tokens = [];
    var depth = 0;
    var cur = null;
    words.forEach(function (w) {
      if (!cur) cur = [w[0], w[1]];
      else { cur[1] = w[1]; }
      var s = line.text.slice(w[0], w[1]);
      depth += (s.match(/[（(]/g) || []).length - (s.match(/[）)]/g) || []).length;
      if (depth <= 0) { tokens.push(cur); cur = null; depth = 0; }
    });
    if (cur) tokens.push(cur);

    /* 没有空格（日文）又是多人：单字分色 */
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

  /* 一行歌词 → HTML（按 segments 切段上色） */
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

    return html || esc(line.text);
  }

  function performerChar(pid) {
    var list = (state.lyrics && state.lyrics.performers) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].performerId === pid) return list[i].characterId;
    }
    return null;
  }

  function colorOf(cid) {
    return (CHARACTERS[cid] && CHARACTERS[cid].color) || "#f4785f";
  }

  /* 官方色偏浅，正文里压暗一点保证可读；卡面标签/高亮条仍用原色 */
  function shade(hex, k) {
    var n = parseInt(hex.slice(1), 16);
    var r = Math.round(((n >> 16) & 255) * (1 - k));
    var g = Math.round(((n >> 8) & 255) * (1 - k));
    var b = Math.round((n & 255) * (1 - k));
    return "#" + [r, g, b].map(function (v) {
      return ("0" + v.toString(16)).slice(-2);
    }).join("");
  }

  function textColorOf(cid) {
    return shade(colorOf(cid), 0.26);
  }

  /* 舞台大字用更接近官方的浅色，靠字号和字重撑可读性 */
  function overlayColorOf(cid) {
    return shade(colorOf(cid), 0.08);
  }



  /* ---------- 卡面 ---------- */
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

  function buildCast() {
    var performers = (state.lyrics && state.lyrics.performers) || [];
    el.cast.innerHTML = "";
    performers.forEach(function (p) {
      var ch = CHARACTERS[p.characterId];
      var item = document.createElement("button");
      item.type = "button";
      item.className = "ktv-cast__item";
      item.setAttribute("data-cid", p.characterId);
      item.setAttribute("title", (ch ? ch.cn : p.name) + " · 点一下换张卡面");
      item.style.setProperty("--c", colorOf(p.characterId));

      var asset = pickCard(p.characterId);
      var img = document.createElement("img");
      img.alt = (ch ? ch.cn : p.name) + " 卡面";
      img.loading = "lazy";
      if (asset) {
        img.src = cardUrl(asset);
        img.setAttribute("data-asset", asset);
      } else {
        item.hidden = true;
      }

      var name = document.createElement("span");
      name.className = "ktv-cast__name";
      name.textContent = ch ? ch.cn : p.name;

      item.appendChild(img);
      item.appendChild(name);
      item.addEventListener("click", function () {
        var next = pickCard(p.characterId, img.getAttribute("data-asset"));
        if (next) {
          img.setAttribute("data-asset", next);
          img.src = cardUrl(next);
        }
      });
      el.cast.appendChild(item);
    });
  }

    /* ---------- 高亮 ---------- */
  /* 某一时刻该显示哪几句：正常一句；如果后面几句和它同一时刻开始
     （游戏里就是并排显示的多句，比如 ハイタッチ / みんなすごい / 圧倒的な魅力…），
     就把它们并成一组，一起显示，避免「句子一闪而过/像丢了」 */
  function groupAt(t) {
    var lines = state.lines;
    /* 预读行只在下一句快开始时（2.5 秒内）才露出来，否则长间奏里会提前挂着
       一句很远的话，看起来像多出来一句 */
    var PREVIEW_LEAD = 2.5;

    var idx = -1;
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].start <= t + 0.001) idx = i;
      else break;
    }
    if (idx < 0 || t > lines[idx].end + 0.4) {
      var nxt = -1;
      for (var j = 0; j < lines.length; j++) {
        if (lines[j].start > t) { nxt = j; break; }
      }
      if (nxt >= 0 && lines[nxt].start - t > PREVIEW_LEAD) nxt = -1;
      return { ids: [], next: nxt };
    }
    var ids = [idx];
    var k = idx + 1;
    while (k < lines.length &&
           lines[k].start - lines[idx].start < 0.15 &&
           lines[k].start <= lines[idx].end + 0.05) {
      ids.push(k);
      k += 1;
    }
    var next = k < lines.length ? k : -1;
    if (next >= 0) {
      var sameText = (lines[next].text || "").replace(/\s/g, "") ===
                     (lines[ids[ids.length - 1]].text || "").replace(/\s/g, "");
      /* 下一句和当前句文字一模一样（副歌重复）时不预读，否则看起来像重复了一行 */
      if (sameText || lines[next].start - t > PREVIEW_LEAD) next = -1;
    }
    return { ids: ids, next: next };
  }

  function setCurrent(ids, nxt) {
    if (!ids) ids = [];
    var key = ids.join(",") + "|" + nxt;
    if (key === state.curKey) return;
    state.curKey = key;
    state.current = ids.length ? ids[ids.length - 1] : -1;
    state.next = nxt;

    state.items.forEach(function (li, i) {
      li.classList.toggle("is-current", ids.indexOf(i) >= 0);
    });

    var cast = el.cast.querySelectorAll(".ktv-cast__item");
    var active = {};
    ids.forEach(function (idx) {
      var line = state.lines[idx];
      if (!line) return;
      (line.segments || []).forEach(function (seg) {
        (seg.performerIds || []).forEach(function (pid) {
          var cid = performerChar(pid);
          if (cid != null) active[cid] = true;
        });
      });
    });
    Array.prototype.forEach.call(cast, function (item) {
      item.classList.toggle("is-singing", !!active[item.getAttribute("data-cid")]);
    });

    var last = ids.length ? state.items[ids[ids.length - 1]] : null;
    if (last) {
      var box = el.lyrics;
      var boxRect = box.getBoundingClientRect();
      var liRect = last.getBoundingClientRect();
      var delta = liRect.top - boxRect.top;
      box.scrollTop = Math.max(0, box.scrollTop + delta - (box.clientHeight - liRect.height) / 2);
    }

    renderOverlay(ids, nxt);
  }

  /* 这句有几个人唱（按出场顺序去重） */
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

  /* 多人同句：整句文字自上而下按演唱者应援色渐变
     （2 人 → 上橙下蓝；3 人 → 上中下三等分） */
  function lineGradient(line) {
    var singers = lineSingers(line);
    if (singers.length < 2) return "";
    var n = singers.length;
    var stops = [];
    for (var i = 0; i < n; i++) {
      var a = 100 * i / n;
      var b = 100 * (i + 1) / n;
      /* 官方色偏浅，压暗一点再进渐变，不然小字会糊成一片 */
      var c = shade(singers[i].color, 0.22);
      /* 每段两端各留 1.2% 做柔和过渡，色块之间不会太硬 */
      stops.push(c + " " + (i === 0 ? 0 : (a + 1.2)).toFixed(1) + "%");
      stops.push(c + " " + (i === n - 1 ? 100 : (b - 1.2)).toFixed(1) + "%");
    }
    return "linear-gradient(180deg, " + stops.join(", ") + ")";
  }

  /* 两行交替：偶数句在上（贴左），奇数句在下（贴右）；另一行放下一句预读
     同一时刻有多句时（游戏里并排显示的那几句）合并到同一行，用空格隔开 */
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

    if (ids && ids.length) {
      var head = ids[0];
      var slot = head % 2;
      if (used[slot]) slot = 1 - slot;

      var parts = ids.map(function (i) { return renderLine(state.lines[i]); });
      var row = rows[slot];
      row.innerHTML = '<span class="ktv__text">' + parts.join(" ") + "</span>";
      row.classList.add("is-current");
      var lg = lineGradient(state.lines[head]);
      if (lg) {
        row.style.setProperty("--lg", lg);
        row.classList.add("is-linegrad");
      }
      used[slot] = true;
      hasContent = true;
    }

    if (nxt >= 0 && state.lines[nxt]) {
      var slot2 = nxt % 2;
      if (!used[slot2]) {
        var r2 = rows[slot2];
        r2.innerHTML = '<span class="ktv__text">' + esc(state.lines[nxt].text) + "</span>";
        r2.classList.add("is-next");
        used[slot2] = true;
        hasContent = true;
      }
    }

    if (el.overlay) el.overlay.classList.toggle("is-idle", !hasContent);
  }

  /* ---------- 播放控制 ---------- */
  function tick() {
    if (!state.playing) return;
    var t = el.audio.currentTime || 0;
    var g = groupAt(t);
    setCurrent(g.ids, g.next);
    var d = el.audio.duration || (state.lyrics && state.lyrics.duration) || 0;
    el.fill.style.width = d ? (t / d * 100).toFixed(2) + "%" : "0%";
    el.time.textContent = fmt(t) + " / " + fmt(d);
    requestAnimationFrame(tick);
  }

  function setPlaying(on) {
    state.playing = on;
    el.toggle.setAttribute("aria-pressed", on ? "true" : "false");
    el.toggle.querySelector(".ktv__play-text").textContent = on ? "暂停" : "播放";
    var use = el.toggle.querySelector("use");
    if (use) use.setAttribute("href", on ? "#i-pause" : "#i-play");
    if (on) {
      var p = el.audio.play();
      if (p && p.catch) p.catch(function () { setPlaying(false); });
      requestAnimationFrame(tick);
    } else {
      el.audio.pause();
    }
  }

  function seekTo(clientX) {
    var rect = el.bar.getBoundingClientRect();
    var d = el.audio.duration || (state.lyrics && state.lyrics.duration) || 0;
    if (!d) return;
    var ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    el.audio.currentTime = Math.max(state.introSkip, ratio * d);
    var g2 = groupAt(el.audio.currentTime);
    setCurrent(g2.ids, g2.next);
  }

  /* ---------- 构建 ---------- */
  /* 这一行有谁在唱（去重、保持出场顺序） */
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

  function buildLyrics() {
    el.lyrics.innerHTML = "";
    state.items = [];
    state.lines.forEach(function (line, i) {
      var li = document.createElement("li");
      li.className = "ktv-line";
      li.setAttribute("data-i", i);

      var avatars = document.createElement("div");
      avatars.className = "ktv-line__avatars";
      lineCharacters(line).forEach(function (cid) {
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

      li.appendChild(avatars);
      li.appendChild(body);

      li.addEventListener("click", function () {
        el.audio.currentTime = Math.max(0, line.start - 0.15);
        var gi = groupAt(line.start + 0.02);
        setCurrent(gi.ids, gi.next);
        if (!state.playing) setPlaying(true);
      });

      el.lyrics.appendChild(li);
      state.items.push(li);
    });
  }

  function applyToggles() {
    el.lyrics.classList.toggle("no-ruby", !el.optRuby.checked);
    el.lyrics.classList.toggle("no-trans", !el.optTrans.checked);
    el.lyrics.classList.toggle("no-romaji", !el.optRomaji.checked);
  }

  /* 前奏是一段空白静音（这个曲库普遍 8~9 秒），进页面就把播放点挪过去 */
  function applyIntroSkip() {
    var s = state.introSkip || 0;
    if (!s) return;
    if (el.audio.currentTime < s) {
      el.audio.currentTime = s;
      var gs = groupAt(s);
      setCurrent(gs.ids, gs.next);
    }
    if (el.time) {
      el.time.textContent = fmt(el.audio.currentTime) + " / " + fmt(el.audio.duration || 0);
    }
  }

  /* ---------- 启动 ---------- */
  function boot() {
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

      /* 26 个角色的中文名 / 配色 / 头像 slug（有就覆盖内置的 5 个） */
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

      var song = null;
      if (index && index.songs) {
        song = index.songs.filter(function (s) { return String(s.id) === String(id); })[0];
      }
      if (!song && music && music.songs) {
        song = music.songs.filter(function (s) { return String(s.id) === String(id); })[0];
      }
      if (!song) song = { id: id, title: "未知曲目", composer: "" };

      /* 每首歌的前奏空白不一样，索引里有就用索引的 */
      state.introSkip = typeof song.introSkip === "number" ? song.introSkip : INTRO_SKIP;

      if (el.title) el.title.textContent = song.title;
      if (el.sub) el.sub.textContent = [song.composer, "セカイver. / 「世界」ver."].filter(Boolean).join(" · ");
      if (el.jacket && song.jacket) el.jacket.src = song.jacket;
      if (song.audio) el.audio.src = song.audio;

      if (!lyrics) {
        el.cast.innerHTML = "";
        el.lyrics.innerHTML = '<li class="ktv__empty">这首歌还没有 KTV 歌词数据。</li>';
        return;
      }

      state.song = song;
      state.lyrics = lyrics;
      state.lines = (lyrics.lines || []).slice().sort(function (a, b) { return a.start - b.start; });

      buildCast();
      buildLyrics();
      applyToggles();
      setCurrent([], 0);

      el.audio.addEventListener("loadedmetadata", applyIntroSkip);
      el.audio.addEventListener("canplay", applyIntroSkip);
      el.audio.addEventListener("durationchange", applyIntroSkip);
      /* 不管从哪里开始播，都跳过前奏静音 */
      el.audio.addEventListener("play", applyIntroSkip);
      el.audio.addEventListener("ended", function () { setPlaying(false); });
      /* 有些浏览器元数据早就绪（缓存命中），事件已经错过，立刻补一次 */
      applyIntroSkip();
      setTimeout(applyIntroSkip, 400);
      setTimeout(applyIntroSkip, 1500);
    }).catch(function (err) {
      el.lyrics.innerHTML = '<li class="ktv__empty">歌词加载失败：' + esc(err.message) + "</li>";
    });

    if (el.toggle) {
      el.toggle.addEventListener("click", function () { setPlaying(!state.playing); });
    }
    if (el.bar) {
      el.bar.addEventListener("click", function (e) { seekTo(e.clientX); });
    }
    [el.optRuby, el.optTrans, el.optRomaji].forEach(function (box) {
      if (box) box.addEventListener("change", applyToggles);
    });

    /* 键盘：空格播放 / 暂停（不在输入框里时） */
    document.addEventListener("keydown", function (e) {
      if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
      if (e.code === "Space" && root.contains(document.activeElement)) {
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
