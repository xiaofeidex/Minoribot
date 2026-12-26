/* ==========================================================================
   花花Bot · 主题交互层
   - 顶栏注入：紧凑导航（导航 / 快捷入口）+ 时钟
   - 圆盘导航（YHMX 风格，弹簧驱动）
   - 页面转场幕布 + 入场动画
   ========================================================================== */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var PAGES = {
    "index.html": { no: "01", name: "首页", en: "HOME" },
    "help.html": { no: "06", name: "使用帮助", en: "HELP" },
    "display.html": { no: "05", name: "效果展示", en: "DISPLAY" },
    "songs.html": { no: "02", name: "歌曲一览", en: "SONGS" },
    "games.html": { no: "03", name: "摸摸豪斯", en: "GAMES" },
    "gomoku.html": { no: "03", name: "五子棋", en: "GOMOKU" },
    "gomoku-online.html": { no: "03", name: "联机五子棋", en: "GOMOKU" },
    "flap.html": { no: "03", name: "实乃里会飞", en: "FLAP" },
    "doudizhu.html": { no: "03", name: "斗地主", en: "DOU DIZHU" },
    "ktv.html": { no: "02", name: "KTV 歌词", en: "KTV" },
    "hop.html": { no: "03", name: "世界跳跳", en: "HOP" },
    "oshi.html": { no: "03", name: "猜推角", en: "OSHI" },
    "tap.html": { no: "03", name: "戳戳角色", en: "TAP" },
    "changelog.html": { no: "04", name: "更新日志", en: "CHANGELOG" }
  };

  function currentPageId() {
    var m = /(?:^|\s)page-([a-z-]+)/.exec(document.body.className || "");
    var key = m ? m[1] : "index";
    var map = {
      index: "home", songs: "songs", games: "games", changelog: "log",
      display: "display", help: "help", ktv: "songs", "gomoku": "games",
      "gomoku-online": "games", flap: "games", doudizhu: "games", hop: "games", oshi: "games", tap: "games"
    };
    return map[key] || "home";
  }

  /* ---------------- 图标 ---------------- */
  var ICONS = {
    compass: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21"/><path d="M15.8 8.2 13 13l-4.8 2.8L11 11z" fill="currentColor" stroke="none"/></svg>',
    cube: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 2.6 21 7.5v9L12 21.4 3 16.5v-9z"/><path d="M3 7.5 12 12.4l9-4.9M12 12.4v9"/></svg>',
    music: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
    gamepad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 7h9a5 5 0 0 1 5 5l-.5 4.5a2.4 2.4 0 0 1-4.2 1.4L15.4 17H8.6l-1.4 1a2.4 2.4 0 0 1-4.2-1.5L2.5 12a5 5 0 0 1 5-5z"/><path d="M7 10v4M5 12h4"/><circle cx="16" cy="11" r=".8" fill="currentColor" stroke="none"/><circle cx="18" cy="13.5" r=".8" fill="currentColor" stroke="none"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/><path d="M8 7.5h8M8 11h6"/></svg>'
  };

  /* ---------------- 顶栏注入 ---------------- */
  function initHeader() {
    var header = document.querySelector(".site-header .header-inner");
    if (!header) return;
    var pageId = currentPageId();
    var links = pageId === "home"
      ? [
          { href: "songs.html", label: "歌曲一览", icon: ICONS.music },
          { href: "games.html", label: "摸摸豪斯", icon: ICONS.gamepad },
          { href: "help.html", label: "使用帮助", icon: ICONS.book }
        ]
      : [{ href: "index.html", label: "首页", icon: ICONS.cube }];

    var nav = document.createElement("nav");
    nav.className = "hh-nav";
    nav.setAttribute("aria-label", "主导航");
    nav.innerHTML = '<button type="button" class="hh-nav-trigger" data-open-dial title="栏目导航 (T)">' +
      ICONS.compass + "<span>导航</span></button>" +
      '<span class="hh-vline" aria-hidden="true"></span>' +
      links.map(function (l) {
        return '<a href="' + l.href + '">' + l.icon + "<span>" + l.label + "</span></a>";
      }).join("");

    var brand = header.querySelector(".brand");
    if (brand && brand.nextSibling) header.insertBefore(nav, brand.nextSibling);
    else header.appendChild(nav);

    var actions = header.querySelector(".header-actions");
    if (actions) {
      var clock = document.createElement("span");
      clock.className = "hh-clock";
      clock.id = "hh-clock";
      actions.insertBefore(clock, actions.firstChild);
    }
    updateClock();
    setInterval(updateClock, 10000);
  }
  function updateClock() {
    var el = document.getElementById("hh-clock");
    if (!el) return;
    var d = new Date();
    el.textContent = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  /* ---------------- 弹簧 ---------------- */
  function Spring(value, hz, damping, epsilon) {
    this.hz = hz; this.damping = damping; this.epsilon = epsilon;
    this.value = value; this.target = value; this.velocity = 0;
  }
  Spring.prototype.moving = function () {
    return this.value !== this.target || this.velocity !== 0;
  };
  Spring.prototype.snap = function (v) {
    this.target = this.value = v === undefined ? this.target : v;
    this.velocity = 0;
    return this.value;
  };
  Spring.prototype.step = function (dt) {
    if (!this.moving() || dt <= 0) return this.value;
    var w = this.hz * 2 * Math.PI, z = this.damping, a = w * z;
    var x = this.value - this.target, v = this.velocity, f, g, b, e;
    if (z < 0.99999) {
      b = w * Math.sqrt(1 - z * z); e = Math.exp(-a * dt);
      f = e * Math.cos(b * dt); g = (e * Math.sin(b * dt)) / b;
    } else if (z > 1.00001) {
      b = w * Math.sqrt(z * z - 1);
      var one = Math.exp((-a + b) * dt), two = Math.exp((-a - b) * dt);
      f = (one + two) / 2; g = (one - two) / 2 / b;
    } else { f = Math.exp(-w * dt); g = dt * f; }
    var dx = x * f + (v + a * x) * g;
    this.velocity = v * f - (a * v + w * w * x) * g;
    if (Math.abs(dx) < this.epsilon && Math.abs(this.velocity) < w * this.epsilon) return this.snap();
    this.value = this.target + dx;
    return this.value;
  };
  function runner(draw) {
    var handle = 0, prev = 0;
    function tick(time) {
      var dt = Math.min(0.08, Math.max(0.001, (time - prev) * 0.001));
      prev = time; handle = 0;
      if (draw(dt) && !handle) handle = requestAnimationFrame(tick);
    }
    return function wake() {
      if (!handle) { prev = performance.now(); handle = requestAnimationFrame(tick); }
    };
  }
  function nearestAngle(from, to) {
    return to + Math.round((from - to) / 360) * 360;
  }

  /* ---------------- 圆盘导航 ---------------- */
  var SECTIONS = [
    { id: "home",    no: "01", name: "首页",     en: "HOME",      href: "index.html",    sub: "01 / 花里实乃里",   icon: ICONS.cube },
    { id: "songs",   no: "02", name: "歌曲一览", en: "SONGS",     href: "songs.html",    sub: "02 / 741 首全曲库", icon: ICONS.music },
    { id: "games",   no: "03", name: "摸摸豪斯", en: "GAMES",     href: "games.html",    sub: "03 / 09 款小游戏",  icon: ICONS.gamepad },
    { id: "log",     no: "04", name: "更新日志", en: "CHANGELOG", href: "changelog.html", sub: "04 / 版本记录",    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg>' },
    { id: "display", no: "05", name: "效果展示", en: "DISPLAY",   href: "display.html",  sub: "05 / 效果预览",     icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 2l1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>' },
    { id: "help",    no: "06", name: "使用帮助", en: "HELP",      href: "help.html",     sub: "06 / 使用文档",     icon: ICONS.book }
  ];
  var DESKTOP_ANGLES = [-50, -90, -130, 50, 90, 130];
  var POLAR_ANGLES = [-40, 0, 40, -140, 180, 140];

  function polar(deg, r) {
    var rad = (deg * Math.PI) / 180;
    return { x: 500 + Math.sin(rad) * r, y: 500 - Math.cos(rad) * r };
  }
  function polarMap(deg, r) {
    var rad = (deg * Math.PI) / 180;
    return { x: 150 + Math.sin(rad) * r, y: 150 - Math.cos(rad) * r };
  }

  function ringsHTML() {
    var nums = "";
    var cards = { 0: "N", 90: "E", 180: "S", 270: "W" };
    for (var a = 0; a < 360; a += 30) {
      var p;
      if (cards[a]) {
        p = polar(a, 276);
        nums += '<text x="' + p.x.toFixed(1) + '" y="' + p.y.toFixed(1) + '" fill="currentColor" stroke="none" font-family="Martian,monospace" font-size="16" font-weight="700" text-anchor="middle" dominant-baseline="central">' + cards[a] + "</text>";
      } else {
        p = polar(a, 254);
        nums += '<text x="' + p.x.toFixed(1) + '" y="' + p.y.toFixed(1) + '" fill="currentColor" stroke="none" font-family="Martian,monospace" font-size="11" text-anchor="middle" dominant-baseline="central" opacity=".75">' + a + "</text>";
      }
    }
    return '<svg class="nd-rings" viewBox="0 0 1000 1000" aria-hidden="true">' +
      '<g fill="none" stroke="currentColor">' +
        '<g class="nd-slow">' +
          '<circle cx="500" cy="500" r="478" stroke-opacity=".5" stroke-width="16" stroke-dasharray="2 8.6"/>' +
          '<circle cx="500" cy="500" r="448" stroke-opacity=".35" stroke-width="1.5"/>' +
          '<circle cx="500" cy="500" r="424" stroke-opacity=".4" stroke-width="1.5"/>' +
          '<circle cx="500" cy="500" r="398" stroke-opacity=".3" stroke-width="1"/>' +
          '<circle cx="500" cy="500" r="352" stroke-opacity=".25" stroke-width="1" stroke-dasharray="3 7"/>' +
        "</g>" +
        '<circle cx="500" cy="500" r="318" stroke-opacity=".5" stroke-width="14" stroke-dasharray="1.6 8.8"/>' +
        '<g class="nd-acc-ring"><circle cx="500" cy="500" r="318" stroke="#ff7a5c" stroke-opacity=".85" stroke-width="14" stroke-dasharray="2 51" stroke-dashoffset="14"/></g>' +
        '<circle cx="500" cy="500" r="288" stroke-opacity=".4" stroke-width="1.5"/>' +
        '<circle cx="500" cy="500" r="246" stroke-opacity=".4" stroke-width="1.5"/>' +
        '<circle cx="500" cy="500" r="234" stroke-opacity=".3" stroke-width="1" stroke-dasharray="1 5"/>' +
        '<path d="M500 14v46M500 940v46M14 500h46M940 500h46" stroke-opacity=".45" stroke-width="1.5"/>' +
      "</g>" +
      '<g fill="none" stroke="currentColor" stroke-opacity=".14" stroke-width="1.1">' +
        '<path d="M-30 240c90-120 260-150 420-60s310 150 420 40 230-90 330-10 120 230 40 330-260 190-420 140-270-130-400-120-260 90-340-40-60-190-50-280z"/>' +
        '<path d="M-10 300c80-100 230-120 360-50s280 130 380 40 200-70 280-10 100 190 30 280-220 160-360 120-230-110-340-100-220 80-290-30-50-150-60-250z"/>' +
        '<path d="M640 40c120 60 190 180 150 300s-140 190-250 170-160-120-140-230 70-170 130-220 70-40 110-20z"/>' +
      "</g>" + nums + "</svg>";
  }

  function mapHTML(angles) {
    var blobs = '<g fill="none" stroke="currentColor" stroke-opacity=".16" stroke-width="1.2">' +
      '<path d="M28 118C58 76 116 60 168 74S266 112 274 156 232 232 168 240 56 228 34 188"/>' +
      '<path d="M50 132C74 100 120 88 164 100S244 128 250 158 216 214 164 218 72 208 54 178"/>' +
      '<path d="M78 142C96 120 130 112 162 122S220 142 224 162 198 196 162 198 94 190 80 170"/>' +
      '<path d="M110 150C122 136 142 132 162 138S194 150 196 162 180 180 160 180 120 174 112 164"/>' +
      "</g>";
    var route = '<g class="nd-gear-map">' +
      '<circle cx="150" cy="150" r="70" fill="none" stroke="currentColor" stroke-opacity=".26" stroke-width="1" stroke-dasharray="2 6"/>' +
      '<circle cx="150" cy="150" r="86" fill="none" stroke="currentColor" stroke-opacity=".12" stroke-width="1"/></g>';
    var stations = SECTIONS.map(function (s, i) {
      var p = polarMap(angles[i], 70);
      var t = polarMap(angles[i], 89);
      return '<g class="nd-station" data-index="' + i + '">' +
        '<circle class="nd-halo" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="5"/>' +
        '<circle class="nd-dot" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="3.4"/>' +
        '<text x="' + t.x.toFixed(1) + '" y="' + t.y.toFixed(1) + '" text-anchor="middle" dominant-baseline="central" font-family="Martian,monospace" font-size="8">' + s.no + "</text></g>";
    }).join("");
    return blobs + route + stations;
  }

  function bladeHTML(a, i) {
    var half = 20.0, inner = 360, outer = 650, mid = 505;
    var R = Math.PI / 180;
    function pt(r, ang) {
      var rad = ang * R;
      return [(r * Math.sin(rad)).toFixed(2), (-r * Math.cos(rad)).toFixed(2)];
    }
    var c = pt(mid, a);
    var path = "M" + pt(inner, -half).join(" ") +
      "L" + pt(outer - 34, -half).join(" ") +
      "L" + pt(outer, -half + 2.2).join(" ") +
      "A" + outer + " " + outer + " 0 0 1 " + pt(outer, half).join(" ") +
      "L" + pt(inner + 30, half).join(" ") +
      "L" + pt(inner, half - 3).join(" ") +
      "A" + inner + " " + inner + " 0 0 0 " + pt(inner, -half).join(" ") + "Z";
    var ticks = "";
    for (var k = -5; k <= 5; k++) {
      var ang = k * 2.6;
      ticks += "M" + pt(k % 2 === 0 ? 738 : 748, ang).join(" ") + "L" + pt(760, ang).join(" ");
    }
    var outerArc = "M" + pt(outer - 10, -half + 2.6).join(" ") + "A" + (outer - 10) + " " + (outer - 10) + " 0 0 1 " + pt(outer - 10, half - 2.6).join(" ");
    var innerArc = "M" + pt(inner + 9, -half + 5.2).join(" ") + "A" + (inner + 9) + " " + (inner + 9) + " 0 0 1 " + pt(inner + 9, half - 5.2).join(" ");
    return '<svg class="nd-blade" viewBox="' + (c[0] - 250).toFixed(1) + " " + (c[1] - 250).toFixed(1) + ' 500 500" aria-hidden="true">' +
      '<defs><clipPath id="ndclip' + i + '"><path d="' + path + '"/></clipPath>' +
      '<linearGradient id="ndsheen' + i + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>' +
      '<g transform="rotate(' + a.toFixed(1) + ')">' +
        '<path class="nd-blade-shadow" d="' + path + '" transform="translate(4 6)"/>' +
        '<path class="nd-blade-plate" d="' + path + '"/>' +
        '<g clip-path="url(#ndclip' + i + ')">' +
          '<path class="nd-blade-sheen" d="' + path + '" fill="url(#ndsheen' + i + ')"/>' +
          '<path class="nd-blade-line" d="' + outerArc + '"/>' +
          '<path class="nd-blade-line" d="' + innerArc + '"/>' +
          '<path class="nd-blade-line" d="' + ticks + '"/>' +
        "</g>" +
        '<path class="nd-blade-line" d="' + path + '" stroke-width="1.7"/>' +
      "</g></svg>";
  }

  function dialHTML() {
    var wedges = SECTIONS.map(function (s, i) {
      return '<button class="nd-wedge" type="button" data-index="' + i + '" aria-label="' + s.name + '"></button>';
    }).join("");
    return '<div class="navdial" id="navdial" hidden role="dialog" aria-modal="true" aria-label="栏目导航">' +
      '<div class="nd-bg" aria-hidden="true"><svg viewBox="0 0 1440 950" preserveAspectRatio="xMidYMid slice" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".1">' +
        '<path d="M-40 260c130-180 360-220 580-90s430 200 580 60 320-120 460-20 170 320 60 460-360 260-580 190-380-180-560-160-360 120-470-60-90-270-70-380z"/>' +
        '<path d="M10 380c110-150 300-180 480-80s360 170 480 50 260-100 380-20 140 270 50 390-300 220-480 160-320-150-470-140-300 100-390-40-70-220-40-320z"/>' +
        '<path d="M860 30c180 80 300 260 220 440s-240 260-380 220-220-180-180-340 120-240 200-300 90-50 140-20z"/></svg></div>' +
      '<div class="nd-top">' +
        '<div class="nd-title"><i><svg viewBox="0 0 24 24" fill="currentColor"><rect x="2" y="2" width="9" height="9"/><rect x="13" y="2" width="9" height="9"/><rect x="2" y="13" width="9" height="9"/><rect x="13" y="13" width="9" height="9"/></svg></i>栏目导航<small>NAVIGATION</small></div>' +
        '<div class="nd-tools">' +
          '<button class="nd-theme" type="button" aria-label="切换明暗"><span class="nd-moon"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/></svg></span><span class="nd-sun"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8"/></svg></span></button>' +
          '<button class="nd-close" type="button" data-close-dial aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' +
        "</div></div>" +
      '<div class="nd-stage" id="nd-stage">' +
        ringsHTML() +
        '<div class="nd-center" id="nd-center" role="button" tabindex="0" aria-label="进入当前栏目">' +
          '<span class="nd-sweep" aria-hidden="true"></span>' +
          '<svg class="nd-map" viewBox="0 0 300 300" aria-hidden="true"></svg>' +
          '<img class="nd-avatar" src="assets/img/minori-avatar-round.png" alt="">' +
          '<span class="nd-cur" id="nd-cur"></span>' +
          '<div class="nd-curtitle"><b id="nd-name"></b><em id="nd-en"></em></div>' +
        "</div>" + wedges +
        '<div class="nd-pointer" id="nd-pointer" aria-hidden="true"><svg viewBox="0 0 26 26"><path d="M2 3 24 13 2 23l6-10z" fill="currentColor"/></svg></div>' +
      "</div>" +
      '<div class="nd-foot">' +
        '<div class="nd-brand"><b>MINORIBot</b><small>FAN TERMINAL</small></div>' +
        '<div class="nd-hint"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h15l-4-4M20 15H5l4 4"/></svg>拖动转盘切换 · 点按中心进入</div>' +
        '<div class="nd-keys"><kbd>←</kbd><kbd>↑</kbd><kbd>↓</kbd><kbd>→</kbd><span>选择</span><kbd>Enter</kbd><span>确认</span><kbd>Esc</kbd><span>返回</span></div>' +
      "</div></div>";
  }

  function initDial() {
    var currentId = currentPageId();
    var startIdx = 0;
    SECTIONS.forEach(function (s, i) { if (s.id === currentId) startIdx = i; });
    var polarMq = window.matchMedia("(max-width: 760px), (max-aspect-ratio: 10/11)");

    var host = document.createElement("div");
    host.innerHTML = dialHTML();
    var dial = host.firstElementChild;
    document.body.appendChild(dial);

    var stage = dial.querySelector("#nd-stage");
    var pointer = dial.querySelector("#nd-pointer");
    var curEl = dial.querySelector("#nd-cur");
    var titleEl = dial.querySelector(".nd-curtitle");
    var nameEl = dial.querySelector("#nd-name");
    var enEl = dial.querySelector("#nd-en");
    var center = dial.querySelector("#nd-center");
    var mapEl = dial.querySelector(".nd-map");
    var wedges = Array.prototype.slice.call(dial.querySelectorAll(".nd-wedge"));
    var closeBtn = dial.querySelector("[data-close-dial]");
    var themeBtn = dial.querySelector(".nd-theme");
    var stations = [];

    var angles = DESKTOP_ANGLES.slice();
    var selected = startIdx;
    var openFocus = null;
    var dragging = false, dragMoved = false, startAngle = 0, lastMoveAngle = 0, lastMoveTime = 0, angVel = 0;
    var suppressClick = false;

    var pointerSpring = new Spring(DESKTOP_ANGLES[startIdx], 3.6, 0.72, 0.05);
    var wake = runner(function (dt) {
      var v = pointerSpring.step(dt);
      applyAngle(v);
      return pointerSpring.moving();
    });
    function applyAngle(deg) {
      pointer.style.setProperty("--pa", deg.toFixed(2) + "deg");
      dial.style.setProperty("--gear", deg.toFixed(3));
    }

    function nearest(angle) {
      var best = 0, bestD = 999;
      angles.forEach(function (b, i) {
        var d = Math.abs(((angle - b + 540) % 360) - 180);
        if (d < bestD) { bestD = d; best = i; }
      });
      return best;
    }
    function highlight(i, animate) {
      var prev = selected;
      selected = i;
      var s = SECTIONS[i];
      wedges.forEach(function (w, k) {
        w.classList.toggle("is-on", k === i);
        if (k === i) w.setAttribute("aria-current", "true");
        else w.removeAttribute("aria-current");
      });
      stations.forEach(function (st, k) { st.classList.toggle("is-on", k === i); });
      curEl.textContent = s.sub;
      nameEl.textContent = s.name;
      enEl.textContent = s.en;
      stage.dataset.index = String(i);
      if (animate && prev !== i) {
        [curEl, titleEl].forEach(function (el) {
          el.classList.remove("is-swap"); void el.offsetWidth; el.classList.add("is-swap");
        });
        var w = wedges[i];
        w.classList.remove("is-bump"); void w.offsetWidth; w.classList.add("is-bump");
        clearTimeout(w._bumpT);
        w._bumpT = setTimeout(function () { w.classList.remove("is-bump"); }, 500);
      }
    }
    function select(i, animate) {
      i = ((i % SECTIONS.length) + SECTIONS.length) % SECTIONS.length;
      var target = nearestAngle(pointerSpring.value, angles[i]);
      highlight(i, true);
      if (animate === false || reduceMotion) {
        pointerSpring.snap(target);
        applyAngle(target);
      } else {
        pointerSpring.target = target;
        wake();
      }
    }
    function applyLayout(snap) {
      var polar = polarMq.matches;
      dial.classList.toggle("is-polar", polar);
      angles = (polar ? POLAR_ANGLES : DESKTOP_ANGLES).slice();
      wedges.forEach(function (w, i) {
        var a = angles[i];
        var rad = (a * Math.PI) / 180;
        w.style.setProperty("--ax", (Math.sin(rad) * 0.505).toFixed(4));
        w.style.setProperty("--ay", (-Math.cos(rad) * 0.505).toFixed(4));
        w.style.setProperty("--ox", Math.sin(rad).toFixed(4));
        w.style.setProperty("--oy", (-Math.cos(rad)).toFixed(4));
        w.style.setProperty("--in-x", (-Math.sin(rad) * 0.14).toFixed(4));
        w.style.setProperty("--in-y", (Math.cos(rad) * 0.14).toFixed(4));
        w.style.setProperty("--d", String(65 + (i % 3) * 40));
        w.innerHTML = bladeHTML(a, i) +
          '<span class="nd-ico">' + SECTIONS[i].icon + "</span>" +
          "<b>" + SECTIONS[i].name + "</b>" +
          "<small>" + SECTIONS[i].no + " / " + SECTIONS[i].en + "</small>";
      });
      mapEl.innerHTML = mapHTML(angles);
      stations = Array.prototype.slice.call(dial.querySelectorAll(".nd-station"));
      stations.forEach(function (st, k) { st.classList.toggle("is-on", k === selected); });
      var target = nearestAngle(pointerSpring.value, angles[selected]);
      if (snap || reduceMotion) {
        pointerSpring.snap(target);
        applyAngle(target);
      } else {
        pointerSpring.target = target;
        wake();
      }
    }
    function open() {
      if (!dial.hidden) return;
      openFocus = document.activeElement;
      startIdx = 0;
      SECTIONS.forEach(function (s, i) { if (s.id === currentId) startIdx = i; });
      dial.hidden = false;
      selected = startIdx;
      highlight(startIdx, false);
      var entry = angles[startIdx];
      if (reduceMotion) pointerSpring.snap(entry);
      else { pointerSpring.snap(entry - 72); pointerSpring.target = entry; }
      applyAngle(pointerSpring.value);
      dial.classList.remove("is-in");
      void dial.offsetWidth;
      dial.classList.add("is-in");
      try { center.focus({ preventScroll: true }); } catch (e) {}
      if (!reduceMotion) wake();
    }
    function close() {
      if (dial.hidden) return;
      dial.hidden = true;
      dial.classList.remove("is-in");
      if (openFocus && openFocus.focus) {
        try { openFocus.focus({ preventScroll: true }); } catch (e) {}
      }
    }
    function go() {
      var s = SECTIONS[selected];
      window.location.href = s.href;
    }
    function angleAt(e) {
      var r = stage.getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      return (Math.atan2(e.clientX - cx, -(e.clientY - cy)) * 180) / Math.PI;
    }
    function onMove(e) {
      if (!dragging) return;
      var a = angleAt(e);
      var now = performance.now();
      var da = ((a - lastMoveAngle + 540) % 360) - 180;
      var dt = Math.max(8, now - lastMoveTime);
      angVel = angVel * 0.65 + ((da / dt) * 1000) * 0.35;
      lastMoveAngle = a;
      lastMoveTime = now;
      var delta = Math.abs(((a - startAngle + 540) % 360) - 180);
      if (!dragMoved && delta > 3) dragMoved = true;
      if (dragMoved) {
        pointerSpring.snap(a);
        applyAngle(a);
        highlight(nearest(a), true);
      }
    }
    function onUp() {
      if (!dragging) return;
      dragging = false;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (dragMoved) {
        var now = performance.now();
        var projected = pointerSpring.value;
        if (now - lastMoveTime < 140 && Math.abs(angVel) > 160) {
          projected += Math.max(-42, Math.min(42, angVel * 0.07));
        }
        select(nearest(projected), true);
        suppressClick = true;
        setTimeout(function () { suppressClick = false; }, 40);
      }
    }
    stage.addEventListener("pointerdown", function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      dragging = true;
      dragMoved = false;
      startAngle = lastMoveAngle = angleAt(e);
      lastMoveTime = performance.now();
      angVel = 0;
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });
    wedges.forEach(function (w, i) {
      w.addEventListener("pointerenter", function (e) {
        if (dragging || suppressClick) return;
        if (e.pointerType === "touch") return;
        if (selected !== i) select(i, true);
      });
      w.addEventListener("focus", function () {
        if (!dragging && selected !== i) select(i, true);
      });
      w.addEventListener("click", function () {
        if (suppressClick) return;
        if (selected === i) go();
        else select(i, true);
      });
    });
    center.addEventListener("click", function () { if (!suppressClick) go(); });
    center.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); }
    });
    closeBtn.addEventListener("click", close);
    themeBtn.addEventListener("click", function () { dial.classList.toggle("is-light"); });
    dial.addEventListener("click", function (e) { if (e.target === dial) close(); });

    var wheelAcc = 0, wheelSign = 0, wheelAt = 0, wheelStop = 0;
    dial.addEventListener("wheel", function (e) {
      if (dial.hidden || dragging || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      var now = e.timeStamp;
      var delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      var s = delta > 0 ? 1 : -1;
      if (now - wheelAt > 156 || s !== wheelSign) wheelAcc = 0;
      wheelAt = now; wheelSign = s;
      if (now < wheelStop) return;
      wheelAcc += delta * (e.deltaMode ? 32 : 1);
      if (Math.abs(wheelAcc) < 43) return;
      var seq = polarMq.matches ? [0, 1, 2, 5, 4, 3] : [0, 3, 4, 5, 2, 1];
      var pos = seq.indexOf(selected);
      select(seq[(pos + s + 6) % 6], true);
      wheelAcc = 0; wheelStop = now + 119;
    }, { passive: false });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (!dial.hidden) { e.preventDefault(); close(); }
        return;
      }
      if ((e.key === "t" || e.key === "T") && dial.hidden) {
        var tgt = e.target;
        var tag = (tgt && tgt.tagName) || "";
        var editable = /input|textarea|select/i.test(tag) || (tgt && tgt.isContentEditable);
        if (!editable && !e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          open();
        }
        return;
      }
      if (dial.hidden) return;
      if (e.key.indexOf("Arrow") === 0) {
        e.preventDefault();
        var horizontal = e.key === "ArrowLeft" || e.key === "ArrowRight";
        var step = (e.key === "ArrowUp" || e.key === "ArrowLeft") ? -1 : 1;
        var across = polarMq.matches ? !horizontal : horizontal;
        var next = across
          ? (selected + 3) % 6
          : Math.floor(selected / 3) * 3 + ((selected % 3 + step + 3) % 3);
        select(next, true);
        return;
      }
      if (e.key === "Enter") {
        var ae = document.activeElement;
        if (ae === center) return;
        if (ae && (ae.tagName === "BUTTON" || ae.tagName === "A")) return;
        e.preventDefault();
        go();
      }
    });

    Array.prototype.forEach.call(document.querySelectorAll("[data-open-dial]"), function (btn) {
      btn.addEventListener("click", function (e) { e.preventDefault(); open(); });
    });
    if (polarMq.addEventListener) polarMq.addEventListener("change", function () { applyLayout(false); });
    else if (polarMq.addListener) polarMq.addListener(function () { applyLayout(false); });
    applyLayout(true);
    applyAngle(pointerSpring.value);
  }

  /* ---------------- 页面转场 ---------------- */
  function initTransitions() {
    if (reduceMotion) return;
    var curtain = document.createElement("div");
    curtain.className = "hh-curtain";
    curtain.innerHTML = '<div class="hh-curtain__band"></div><div class="hh-curtain__box"><small id="hc-no"></small><b id="hc-name"></b><em id="hc-en"></em></div>';
    document.body.appendChild(curtain);
    var navigating = false;

    document.addEventListener("click", function (e) {
      if (navigating || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a) return;
      if (a.target === "_blank" || a.hasAttribute("download")) return;
      var href = a.getAttribute("href");
      if (!href || href.charAt(0) === "#") return;
      if (/^(mailto:|tel:|javascript:|https?:|\/\/)/i.test(href)) return;
      var url;
      try { url = new URL(href, location.href); } catch (err) { return; }
      if (url.origin !== location.origin) return;
      if (!/\.html$/i.test(url.pathname)) return;
      if (url.pathname === location.pathname) return;
      var file = url.pathname.split("/").pop();
      var meta = PAGES[file] || { no: "", name: file.replace(/\.html$/i, ""), en: "" };
      navigating = true;
      e.preventDefault();
      document.getElementById("hc-no").textContent = meta.no;
      document.getElementById("hc-name").textContent = meta.name;
      document.getElementById("hc-en").textContent = meta.en;
      curtain.classList.add("is-out");
      setTimeout(function () { window.location.href = url.href; }, 470);
    });

    window.addEventListener("pageshow", function () { navigating = false; curtain.classList.remove("is-out"); });
  }

  function init() {
    initHeader();
    initDial();
    initTransitions();
    if (!reduceMotion) {
      document.body.classList.add("hh-enter");
      setTimeout(function () { document.body.classList.remove("hh-enter"); }, 1000);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
