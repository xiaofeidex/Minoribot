/* ==========================================================================
   猜推角 · 引擎与界面（花花Bot）
   玩法与判定算法移植自同人作品「あなたの推しキャラ当てます!!」
   （72bdp5wrmg-cmyk.github.io/prsk_character_random），去掉联机对战、排行榜与上传学习。
   本地计算：贝叶斯更新 + 信息增益选题 + 五档作答 + 最多 30 题。
   ========================================================================== */
(function () {
  "use strict";

  /* ---------------- 常量（与原作一致） ---------------- */
  var THETA = 0.95;      /* 最有力候选概率 >= 0.95 时开始猜（需已答 MINQ 题） */
  var MINQ = 5;          /* 最少问 5 题 */
  var MAXQ = 30;         /* 最多问 30 题 */
  var DK_MULT = 0.45;    /* 答「想不出来」后，同组题的优先级乘 0.45 */
  var MAX_WRONG = 3;     /* 「不是 TA」最多接受 3 次 */
  var NEAR = 0.8;        /* 价值 >= 最优 80% 的题里，按随机种子挑一个 */
  var FAN_EPS = 0.2;     /* 妄想题的印象误差 */
  var FAN_BW = 2.0;      /* 妄想题「标尺」的宽容度 */
  var FAN_BW_U = 3.2;    /* 标了 ?（没把握）的角色 */
  var LEARN_K = 20;            /* 「原表可能错了」的宽容度：把原表当成 K 条数据 */
  var LEARN_CAP = 0.5;         /* 学到的计数最多占一半权重 */
  var LEARN_PW = 0.1;          /* 先验：原表可能错的概率 */
  var LEARN_MAXN = 1000000;    /* 单个计数上限 */
  var LEARN_KEY = "oshi_learn_off"; /* localStorage：1 = 不上传 */
  var LEARN_API_PORT = 8084;   /* 复用成绩服务（score_api.py）的端口 */
  var WORLD_ZH = {
    "教室のセカイ": "教室的世界",
    "ステージのセカイ": "舞台的世界",
    "ストリートのセカイ": "街头的世界",
    "ワンダーランドのセカイ": "奇幻乐园的世界",
    "誰もいないセカイ": "无人世界"
  };

  /* ---------------- 运行状态 ---------------- */
  var D = null, CH = [], NCH = 0, Q = [], QI = {}, FAN_INDEX = {};
  var LK = [], HASNA = [], LIM = 56;
  var S = {
    mode: 56, seed: 0, hist: [], view: "scr-start", guess: -1, pick: -1,
    st: null, cur: null, win: null,
    gid: 0, sent: -1, learnOff: false, learnPending: null, learnTotal: null
  };

  function $(id) { return document.getElementById(id); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function scrollTop() { try { window.scrollTo(0, 0); } catch (e) {} }
  function focusEl(el) {
    if (!el) return;
    if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "-1");
    try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
  }

  /* ==========================================================================
     引擎（与原作算法逐条对应）
     ========================================================================== */
  function scaleVec(lv, bw) {
    var w = [], s = 0, k, h = bw === undefined ? 1.25 : bw;
    for (k = 0; k < 5; k++) { w.push(Math.max(0, 1 - Math.abs(k - lv) / h)); s += w[k]; }
    return w.map(function (x) { return x / s; });
  }
  function truth(qi, c) {
    var q = Q[qi];
    if (q.fan) {
      var fi = FAN_INDEX[q.id];
      var lv = D.fanLevels[fi][c];
      if (lv < 0) return null;
      return scaleVec(lv, D.fanUncertain[fi][c] ? FAN_BW_U : FAN_BW);
    }
    if (D.SC[q.id]) return scaleVec(D.SC[q.id][c]);
    return null;
  }
  function likelihood(qi, c) {
    var q = Q[qi], t = truth(qi, c), a, out = [];
    if (t === null) return null;
    for (a = 0; a < q.opts.length; a++) out.push((1 - q.eps) * t[a] + q.eps / q.opts.length);
    return out;
  }
  function rebuildLK() {
    var qi, c;
    LK = []; HASNA = [];
    for (qi = 0; qi < Q.length; qi++) {
      LK[qi] = []; HASNA[qi] = false;
      for (c = 0; c < NCH; c++) {
        LK[qi].push(likelihood(qi, c));
        if (LK[qi][c] === null) HASNA[qi] = true;
      }
    }
  }
  function nAns(qi) { return Q[qi].opts.length; }
  function naLik(qi, a, p) {
    var num = 0, den = 0, c;
    for (c = 0; c < NCH; c++) {
      if (LK[qi][c] !== null) { num += p[c] * LK[qi][c][a]; den += p[c]; }
    }
    return den > 0 ? num / den : 1 / nAns(qi);
  }
  function posterior(answers, excluded) {
    var p = [], c, i, s = 0, qi, a, lb;
    for (c = 0; c < NCH; c++) { p.push(c >= LIM || excluded.indexOf(c) >= 0 ? 0 : 1); }
    for (i = 0; i < answers.length; i++) {
      if (answers[i].a < 0) { continue; }
      qi = answers[i].q; a = answers[i].a;
      lb = HASNA[qi] ? naLik(qi, a, p) : 0;
      for (c = 0; c < NCH; c++) { p[c] *= LK[qi][c] === null ? lb : LK[qi][c][a]; }
    }
    for (c = 0; c < NCH; c++) { s += p[c]; }
    if (s <= 0) { return p.map(function () { return 0; }); }
    return p.map(function (x) { return x / s; });
  }
  function entropy(p) {
    var h = 0, i;
    for (i = 0; i < p.length; i++) { if (p[i] > 0) { h -= p[i] * Math.log(p[i]) / Math.LN2; } }
    return h;
  }
  function infoGain(qi, p) {
    var n = nAns(qi), h0 = entropy(p), exp = 0, a, c, pa, post, lb;
    for (a = 0; a < n; a++) {
      pa = 0; post = [];
      lb = HASNA[qi] ? naLik(qi, a, p) : 0;
      for (c = 0; c < NCH; c++) {
        post.push(p[c] * (LK[qi][c] === null ? lb : LK[qi][c][a]));
        pa += post[c];
      }
      if (pa <= 0) { continue; }
      exp += pa * entropy(post.map(function (x) { return x / pa; }));
    }
    return h0 - exp;
  }
  function groupMult(answers) {
    var m = {}, i;
    for (i = 0; i < answers.length; i++) {
      if (answers[i].a < 0) {
        var g = Q[answers[i].q].grp;
        m[g] = (m[g] === undefined ? 1 : m[g]) * DK_MULT;
      }
    }
    return m;
  }
  function mix(seed, n) {
    var h = Math.imul(seed >>> 0 ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(n + 1, 0xC2B2AE35);
    h ^= h >>> 16; h = Math.imul(h, 0x7FEB352D); h ^= h >>> 15; h = Math.imul(h, 0x846CA68B); h ^= h >>> 16;
    return h >>> 0;
  }
  function nextQuestion(answers, p, force, pool, seed) {
    var asked = {}, i, best = -1, bestScore = -1, gm = groupMult(answers), qi, sc, mult, near = [];
    for (i = 0; i < answers.length; i++) { asked[answers[i].q] = 1; }
    for (qi = 0; qi < Q.length; qi++) {
      if (asked[qi] || (pool === "fan" && Q[qi].fan !== true) || (pool === "reg" && Q[qi].fan === true)) { continue; }
      mult = gm[Q[qi].grp] === undefined ? 1 : gm[Q[qi].grp];
      sc = Q[qi].know * Q[qi].pri * mult * infoGain(qi, p);
      if (sc > bestScore + 1e-12) { bestScore = sc; best = qi; }
      near.push({ q: qi, sc: sc });
    }
    if (best < 0 || !(force || bestScore > 0.01)) { return -1; }
    if (typeof seed === "number" && isFinite(seed)) {
      near = near.filter(function (x) { return x.sc >= NEAR * bestScore; });
      near.sort(function (a, b) { return b.sc - a.sc || a.q - b.q; });
      return near[mix(seed, answers.length) % near.length].q;
    }
    return best;
  }
  function decide(answers, excluded, seed, pool) {
    var p = posterior(answers, excluded), top = 0, c, qi, n = answers.length;
    if (excluded.length >= MAX_WRONG) { return { act: "giveup", p: p }; }
    for (c = 1; c < NCH; c++) { if (p[c] > p[top]) { top = c; } }
    if (p[top] <= 0) { return { act: "giveup", p: p }; }
    if (n >= MAXQ || (n >= MINQ && p[top] >= THETA)) { return { act: "guess", c: top, p: p }; }
    qi = nextQuestion(answers, p, n < MINQ, pool, seed);
    if (qi < 0) { return { act: "guess", c: top, p: p }; }
    return { act: "ask", q: qi, p: p };
  }
  function countLeft(p) {
    var n = 0, c;
    for (c = 0; c < NCH; c++) { if (p[c] >= 0.01) { n++; } }
    return n;
  }

  /* ---------- 大家学到的答案（与原作 learn() 同一套算法） ----------
     计数 counts[角色][题目][选项] 来自服务器（只累计 +1）。
     每个格子的混合权重：
       w = min(CAP, P(原表错了) * n / (n + K))
     其中 P(原表错了) 用狄利克雷-多项分布的贝叶斯系数算：计数越偏离原表越大。
     计数少时不会乱动原表；上限保证原表至少保留一半权重。 */
  var LG_C = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    var a, t, i;
    if (x < 0.5) { return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x); }
    x -= 1; a = LG_C[0]; t = x + 7.5;
    for (i = 1; i < 9; i++) { a += LG_C[i] / (x + i); }
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function isOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isIdx(k, n) { return /^(0|[1-9][0-9]*)$/.test(k) && Number(k) < n; }
  function isObj(o) { return o !== null && typeof o === "object"; }
  function tableWrong(N, p) {
    var n = 0, lb = 0, a, odds;
    for (a = 0; a < N.length; a++) { n += N[a]; lb += lgamma(LEARN_K * p[a] + N[a]) - lgamma(LEARN_K * p[a]) - N[a] * Math.log(p[a]); }
    lb += lgamma(LEARN_K) - lgamma(LEARN_K + n);
    odds = Math.exp(Math.max(-700, Math.min(700, lb))) * LEARN_PW / (1 - LEARN_PW);
    return odds / (1 + odds);
  }
  function learnWeight(N, p) {
    var n = 0, a;
    for (a = 0; a < N.length; a++) { n += N[a]; }
    return n > 0 ? Math.min(LEARN_CAP, tableWrong(N, p) * n / (n + LEARN_K)) : 0;
  }
  /* raw = 服务器返回的 {c: {"12": {"f_eat": {"2": 5, ...}}}}；先重建原表再混合 */
  function learn(raw) {
    var out = { cells: 0, answers: 0 }, ck, qid, ak, c, qi, byC, byQ, N, n, w, row, a, v, nn;
    rebuildLK();
    if (!isObj(raw) || !isObj(raw.c)) { return out; }
    for (ck in raw.c) {
      if (!isOwn(raw.c, ck) || !isIdx(ck, NCH) || !isObj(raw.c[ck])) { continue; }
      c = Number(ck); byC = raw.c[ck];
      for (qid in byC) {
        if (!isOwn(byC, qid) || !isOwn(QI, qid) || !isObj(byC[qid])) { continue; }
        qi = QI[qid];
        if (LK[qi][c] === null) { continue; }
        nn = nAns(qi); byQ = byC[qid]; N = []; n = 0;
        for (a = 0; a < nn; a++) { N.push(0); }
        for (ak in byQ) {
          if (!isOwn(byQ, ak) || !isIdx(ak, nn)) { continue; }
          v = byQ[ak];
          if (typeof v !== "number" || !isFinite(v) || v < 1) { continue; }
          v = Math.min(Math.floor(v), LEARN_MAXN);
          N[Number(ak)] = v; n += v;
        }
        if (n <= 0) { continue; }
        row = LK[qi][c]; w = learnWeight(N, row);
        for (a = 0; a < nn; a++) { row[a] = (1 - w) * row[a] + w * N[a] / n; }
        out.cells++; out.answers += n;
      }
    }
    return out;
  }
  /* 一局结束时，要上传的计数路径：c/<角色>/<题目 id>/<选项编号>（跳过「想不出来」与不适用的题） */
  function learnPaths(c, answers) {
    var out = [], seen = {}, i, qi, a;
    if (typeof c !== "number" || c % 1 !== 0 || c < 0 || c >= NCH || !Array.isArray(answers)) { return out; }
    for (i = 0; i < answers.length; i++) {
      if (!isObj(answers[i])) { continue; }
      qi = answers[i].q; a = answers[i].a;
      if (typeof qi !== "number" || qi % 1 !== 0 || qi < 0 || qi >= Q.length || seen[qi]) { continue; }
      if (typeof a !== "number" || a % 1 !== 0 || a < 0 || a >= nAns(qi) || LK[qi][c] === null) { continue; }
      seen[qi] = 1;
      out.push("c/" + c + "/" + Q[qi].id + "/" + a);
    }
    return out;
  }

  /* ==========================================================================
     展示辅助
     ========================================================================== */
  function unitLabel(u) { return (D.unitZh && D.unitZh[u]) || D.UNIT_TAG[u] || ""; }
  function unitHex(u) { return (D.unitHex && D.unitHex[u]) || "#161616"; }

  function nameInfo(nm) {
    var i = nm.indexOf("(");
    if (i < 0) return { base: nm, world: "" };
    return { base: nm.slice(0, i), world: nm.slice(i + 1, -1) };
  }
  function displayName(ch) {
    var p = nameInfo(ch.nm);
    var w = p.world ? (WORLD_ZH[p.world] || p.world) : "";
    return { ja: p.base + (w ? "（" + w + "）" : ""), zh: ch.zh };
  }
  function iconSrc(c) { return "assets/img/oshi/c" + pad2(c) + ".webp"; }

  function fillChar(prefix, c) {
    var ch = CH[c];
    var el = $(prefix + "-char");
    if (el) el.style.setProperty("--chc", ch.col || unitHex(ch.u));
    var img = $(prefix + "-img");
    if (img) { img.src = iconSrc(c); img.alt = ch.nm + " 的头像"; }
    var nm = displayName(ch);
    $(prefix + "-unit").textContent = "// " + unitLabel(ch.u);
    $(prefix + "-name").textContent = nm.ja;
    $(prefix + "-zh").textContent = nm.zh;
  }

  /* ==========================================================================
     视图切换
     ========================================================================== */
  var VIEWS = ["scr-start", "scr-q", "scr-guess", "scr-win", "scr-lose"];
  function view(id) {
    VIEWS.forEach(function (v) { var el = $(v); if (el) el.hidden = v !== id; });
    S.view = id;
    scrollTop();
  }

  function state() {
    var ans = [], ex = [];
    S.hist.forEach(function (h) {
      if (h.t === "a") ans.push({ q: h.q, a: h.a });
      else ex.push(h.c);
    });
    return { ans: ans, ex: ex };
  }

  function start(mode) {
    S.mode = mode;
    LIM = mode;
    S.hist = [];
    S.seed = Math.floor(Math.random() * 4294967296);
    S.guess = -1;
    S.pick = -1;
    S.win = null;
    S.gid++;
    S.sent = -1;
    clearLearnMsg();
    /* 统计只在「开局前」混进概率表，避免游戏中途题目被换掉（与原作一致） */
    if (S.learnPending) {
      try {
        var inf = learn(S.learnPending);
        if (inf && inf.cells) {
          S.learnTotal = inf.answers;
        }
      } catch (e) {
        try { learn(null); } catch (e2) {}
      }
      S.learnPending = null;
      updateLearnStatus();
    }
    render();
  }

  function showStart() {
    S.hist = [];
    S.cur = null;
    S.st = null;
    S.guess = -1;
    clearLearnMsg();
    view("scr-start");
    focusEl($("oshi-title"));
  }

  function render() {
    if (!D) return;
    var st = state();
    var d = decide(st.ans, st.ex, S.seed, "fan");
    S.st = st;
    S.cur = d;
    if (d.act === "ask") showQuestion(d, st);
    else if (d.act === "guess") showGuess(d, st);
    else showLose(d, st);
  }

  /* ---------------- 答题屏 ---------------- */
  function showQuestion(d, st) {
    var q = Q[d.q];
    var left = countLeft(d.p);
    $("q-no").textContent = pad2(st.ans.length + 1);
    $("q-left").textContent = String(left);
    $("q-mode").textContent = (S.mode === 26 ? "26 人模式" : "56 人模式");
    $("q-text").textContent = q.zh || q.text;
    $("q-hint").textContent = q.fan ? D.hintFan : D.hintReg;
    $("q-bar").style.width = (Math.max(0, 1 - left / S.mode) * 100).toFixed(1) + "%";
    $("q-back").disabled = !S.hist.length;

    var labels = q.fan ? D.fansZh : (q.zhOpts || D.fansZh);
    var box = $("q-opts");
    box.innerHTML = "";
    labels.forEach(function (txt, k) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "oshi-opt";
      b.setAttribute("data-a", String(k));
      var no = document.createElement("b");
      no.textContent = pad2(k + 1);
      var sp = document.createElement("span");
      sp.textContent = txt;
      b.appendChild(no);
      b.appendChild(sp);
      b.addEventListener("click", function () { answer(k); });
      box.appendChild(b);
    });

    view("scr-q");
    focusEl($("q-text"));
  }

  function answer(k) {
    if (S.view !== "scr-q" || !S.cur || S.cur.act !== "ask") return;
    S.hist.push({ t: "a", q: S.cur.q, a: k });
    render();
  }

  function undo() {
    if (!S.hist.length) return;
    S.hist.pop();
    render();
  }

  /* ---------------- 猜屏 ---------------- */
  function showGuess(d, st) {
    var c = d.c, p = d.p[c];
    S.guess = c;
    fillChar("g", c);
    $("g-say").textContent = st.ex.length
      ? "那……换一个。是 TA 吗？"
      : (p >= 0.9 ? "我很有把握——你的推角是：" : (p >= 0.5 ? "我猜，你的推角是：" : "唔……会是 TA 吗？"));
    $("g-conf").textContent = Math.round(p * 100) + "%";
    $("g-qn").textContent = String(st.ans.length);
    $("g-left").textContent = String(countLeft(d.p));
    $("g-back").disabled = !S.hist.length;
    view("scr-guess");
    focusEl($("g-name"));
  }

  function guessYes() {
    if (S.view !== "scr-guess" || S.guess < 0 || !S.st || !S.cur) return;
    S.win = {
      c: S.guess,
      qn: S.st.ans.length,
      left: countLeft(S.cur.p),
      answers: S.st.ans.slice()
    };
    showWin();
    teach(S.guess, "w-learn-msg");
  }

  function guessNo() {
    if (S.view !== "scr-guess" || S.guess < 0) return;
    S.hist.push({ t: "x", c: S.guess });
    S.guess = -1;
    render();
  }

  /* ---------------- 结果屏 ---------------- */
  function recap(qi, a) {
    var q = Q[qi];
    var label = q.zhShort || q.short || q.zh;
    var val;
    if (a < 0) val = "想不出来";
    else if (q.fan) val = D.fanTagsZh[a];
    else val = (q.zhTags || q.zhOpts || D.fansZh)[a];
    return { label: label, val: val };
  }

  function showWin() {
    var w = S.win;
    var ch = CH[w.c];
    fillChar("w", w.c);
    $("w-qn").textContent = String(w.qn);
    $("w-left").textContent = String(w.left);
    $("w-mode").textContent = S.mode === 26 ? "26 人" : "56 人";

    var list = $("w-recap");
    list.innerHTML = "";
    w.answers.forEach(function (a, i) {
      var r = recap(a.q, a.a);
      var li = document.createElement("li");
      var no = document.createElement("b");
      no.textContent = pad2(i + 1);
      var q = document.createElement("span");
      q.textContent = r.label;
      var v = document.createElement("span");
      v.textContent = r.val;
      li.appendChild(no); li.appendChild(q); li.appendChild(v);
      list.appendChild(li);
    });

    $("w-learn-msg").textContent = "";
    view("scr-win");
    focusEl($("w-title"));
  }

  /* ---------------- 未猜中屏 ---------------- */
  function showLose(d, st) {
    var p = (d && d.p) || [];
    var mode = S.mode;
    var list = [];
    var i;
    for (i = 0; i < mode; i++) { if (p[i] >= 0.01) list.push(i); }
    if (!list.length) { for (i = 0; i < mode; i++) list.push(i); }
    list.sort(function (a, b) { return (p[b] || 0) - (p[a] || 0); });

    var done = $("l-done");
    done.hidden = true;
    done.textContent = "";
    S.pick = -1;

    var box = $("l-picks");
    box.innerHTML = "";
    list.forEach(function (c) {
      var ch = CH[c];
      var nm = displayName(ch);
      var b = document.createElement("button");
      b.type = "button";
      b.className = "oshi-pick";
      b.setAttribute("data-c", String(c));
      b.setAttribute("aria-pressed", "false");
      var img = document.createElement("img");
      img.src = iconSrc(c);
      img.alt = "";
      img.width = 26; img.height = 26;
      var sp = document.createElement("span");
      sp.textContent = nm.ja;
      b.appendChild(img);
      b.appendChild(sp);
      b.addEventListener("click", function () { pickOshi(c); });
      box.appendChild(b);
    });

    $("l-learn-msg").textContent = "";
    view("scr-lose");
    focusEl($("l-title"));
  }

  function pickOshi(c) {
    if (S.view !== "scr-lose") return;
    S.pick = c;
    var btns = $("l-picks").querySelectorAll(".oshi-pick");
    Array.prototype.forEach.call(btns, function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-c") === String(c) ? "true" : "false");
    });
    var ch = CH[c];
    var nm = displayName(ch);
    var done = $("l-done");
    done.hidden = false;
    done.innerHTML = "";
    var b1 = document.createElement("b");
    b1.textContent = nm.ja + "（" + unitLabel(ch.u) + "）";
    done.appendChild(document.createTextNode("原来是 "));
    done.appendChild(b1);
    done.appendChild(document.createTextNode("。记下了，下一局再努力。"));
    teach(c, "l-learn-msg");
  }

  /* ==========================================================================
     学习上传 / 开关 / 状态
     ========================================================================== */
  function apiBase() { return location.protocol + "//" + location.hostname + ":" + LEARN_API_PORT; }

  function clearLearnMsg() {
    ["w-learn-msg", "l-learn-msg"].forEach(function (id) {
      var el = $(id);
      if (el) el.textContent = "";
    });
  }

  function updateLearnStatus() {
    var el = $("oshi-status");
    if (!el) return;
    var parts = ["SOLO PLAY", "本地计算"];
    if (S.learnOff) {
      parts.push("已关闭学习上传");
    } else if (S.learnTotal === null || S.learnTotal === undefined) {
      parts.push("正在读取统计…");
    } else if (S.learnTotal > 0) {
      parts.push("已学 " + S.learnTotal + " 条");
    } else {
      parts.push("暂无学习数据");
    }
    el.textContent = parts.join(" │ ");
  }

  /* 上传一局答案：只发 c/<角色>/<题目>/<选项> 路径，一局只发一次 */
  function teach(c, msgId) {
    var box = $(msgId);
    if (!box) return;
    if (S.sent === S.gid) return;
    S.sent = S.gid;
    var paths = [];
    try { paths = learnPaths(c, S.st ? S.st.ans : []); } catch (e) { paths = []; }
    if (!paths.length) { box.textContent = ""; return; }
    if (S.learnOff) {
      box.textContent = "已关闭「把回答用于改进题库」，这次没有发送。";
      return;
    }
    box.textContent = "正在把这次的回答加入统计…";
    fetch(apiBase() + "/api/oshi/learn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paths: paths })
    }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then(function (j) {
      if (S.sent !== S.gid) return;
      box.textContent = "已把这次回答以计数形式加入统计（" + (j.added || paths.length) + " 条）。大家答得越多，猜得越准。";
      if (typeof j.answers === "number") {
        S.learnTotal = j.answers;
        updateLearnStatus();
      }
    }).catch(function () {
      if (S.sent === S.gid) box.textContent = "没连上统计服务，这次的回答没有发送。";
    });
  }

  function initLearn() {
    var cb = $("learn-opt");
    try { S.learnOff = localStorage.getItem(LEARN_KEY) === "1"; } catch (e) { S.learnOff = false; }
    if (cb) {
      cb.checked = !S.learnOff;
      cb.addEventListener("change", function () {
        S.learnOff = !cb.checked;
        try {
          if (S.learnOff) { localStorage.setItem(LEARN_KEY, "1"); }
          else { localStorage.removeItem(LEARN_KEY); }
        } catch (e) {}
        updateLearnStatus();
      });
    }
    updateLearnStatus();
    fetch(apiBase() + "/api/oshi/learn", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (j && j.c) {
          S.learnPending = j;
          S.learnTotal = typeof j.answers === "number" ? j.answers : 0;
        } else {
          S.learnTotal = 0;
        }
        updateLearnStatus();
      })
      .catch(function () {
        S.learnTotal = null;
        updateLearnStatus();
      });
  }

  /* ==========================================================================
     主题切换
     ========================================================================== */
  function initTheme() {
    var btn = $("theme-btn");
    if (!btn) return;
    function apply(t) {
      document.documentElement.dataset.theme = t;
      try { localStorage.setItem("hh-theme", t); localStorage.setItem("theme", t); } catch (e) {}
    }
    btn.addEventListener("click", function () {
      var cur = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
      apply(cur === "dark" ? "light" : "dark");
    });
  }

  /* ==========================================================================
     事件绑定 + 数据载入
     ========================================================================== */
  function bind() {
    Array.prototype.forEach.call(document.querySelectorAll(".oshi-mode"), function (b) {
      b.addEventListener("click", function () {
        if (b.disabled || !D) return;
        start(parseInt(b.getAttribute("data-mode"), 10));
      });
    });
    $("q-back").addEventListener("click", undo);
    $("q-restart").addEventListener("click", function () { start(S.mode); });
    $("q-dk").addEventListener("click", function () { answer(-1); });
    $("g-yes").addEventListener("click", guessYes);
    $("g-no").addEventListener("click", guessNo);
    $("g-back").addEventListener("click", undo);
    $("w-again").addEventListener("click", function () { start(S.mode); });
    $("w-switch").addEventListener("click", showStart);
    $("l-again").addEventListener("click", function () { start(S.mode); });
    $("l-switch").addEventListener("click", showStart);

    /* 数字键 1–5 直接作答（答题屏） */
    document.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (S.view === "scr-q") {
        var m = /^[1-5]$/.exec(e.key || "");
        if (m) {
          e.preventDefault();
          answer(parseInt(m[0], 10) - 1);
        }
      }
    });
  }

  function initData(data) {
    D = data;
    CH = D.CH;
    NCH = CH.length;
    Q = D.Q;
    QI = {};
    Q.forEach(function (q, i) { QI[q.id] = i; });
    FAN_INDEX = {};
    D.FAN_ITEMS.forEach(function (it, i) { FAN_INDEX[it[0]] = i; });
    rebuildLK();
    Array.prototype.forEach.call(document.querySelectorAll(".oshi-mode"), function (b) { b.disabled = false; });
    updateLearnStatus();
  }

  function init() {
    initTheme();
    initLearn();
    bind();
    fetch("assets/data/oshi.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (data) { initData(data); })
      .catch(function () {
        $("oshi-status").textContent = "题库载入失败，请刷新重试";
      });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
