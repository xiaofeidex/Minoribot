/* ==========================================================================
   花花Bot · 动效脚本（YHMX 手法移植，零依赖）
   - 入场闸门：斜切色带把页面「放出来」，与 theme.js 的出场幕布首尾相接
   - 标题擦出：clip-path inset 从右向左 + 轻微位移落位（WAAPI）
   - 错峰入场：给同组 .reveal 递增 --d
   - 指针视差：只把 --mx / --my 写进少数节点
   - 阅读进度：弹簧驱动，游标随速度倾斜
   - 降级：prefers-reduced-motion 或 localStorage["hh-motion"]="off"
   ========================================================================== */
(function () {
  "use strict";

  var doc = document;
  var root = doc.documentElement;

  /* ---------- 降级开关 ---------- */
  var reduce = false;
  try {
    reduce =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      localStorage.getItem("hh-motion") === "off";
  } catch (e) {
    reduce = false;
  }
  root.dataset.motion = reduce ? "off" : "live";

  /* ---------- WAAPI 包装：统一缓动、登记在播动画、关闭动态时可直接收尾 ---------- */
  var live = new Set();
  var TIME_CURVE = "cubic-bezier(.17,.77,.17,1)";

  function animate(node, frames, duration, delay, easing) {
    if (reduce || !node || !node.animate) return null;
    var a = node.animate(frames, {
      duration: duration,
      delay: delay || 0,
      easing: easing || TIME_CURVE,
      fill: "backwards"
    });
    live.add(a);
    var clear = function () { live.delete(a); };
    a.finished.then(clear, clear);
    return a;
  }
  function finishAll() {
    live.forEach(function (a) { if (a.playState !== "idle") a.finish(); });
  }

  /* ---------- 弹簧（解析解阻尼振子，保留上一帧速度） ---------- */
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

  /* 只有真正在动的部件才请求下一帧 */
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

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /* ---------- 1. 入场闸门 ---------- */
  function gate() {
    if (reduce || !doc.body) return;
    var nav = null;
    try {
      var entries = performance.getEntriesByType && performance.getEntriesByType("navigation");
      nav = entries && entries[0] ? entries[0].type : null;
    } catch (e) { nav = null; }
    if (nav === "back_forward") return; /* bfcache 恢复不再重播 */

    var g = doc.createElement("div");
    g.className = "hh-gate";
    g.setAttribute("aria-hidden", "true");
    g.innerHTML = '<div class="hh-gate__band"></div><div class="hh-gate__mark">MINORIBot</div>';
    doc.body.appendChild(g);

    var w = window.innerWidth || 1440;
    var h = window.innerHeight || 900;
    var bias = Math.min(9, (9 * h) / w);
    var mark = function (v) {
      return "polygon(0 0," + (v + bias).toFixed(2) + "% 0," + (v - bias).toFixed(2) + "% 100%,0 100%)";
    };
    var DUR = 520;
    var band = g.firstElementChild;

    var a = g.animate(
      [{ clipPath: mark(100) }, { clipPath: mark(-9) }],
      { duration: DUR, easing: "cubic-bezier(.69,.02,.17,1)", fill: "forwards" }
    );
    band.animate(
      [{ transform: "translateX(" + w + "px)" }, { transform: "translateX(-" + Math.round(w * 0.2) + "px)" }],
      { duration: DUR, easing: "cubic-bezier(.69,.02,.17,1)", fill: "forwards" }
    );

    var kill = function () { if (g.parentNode) g.parentNode.removeChild(g); };
    a.finished.then(kill, kill);
    setTimeout(kill, DUR + 600); /* 兜底：任何异常都不能把页面盖住 */
  }

  /* ---------- 2. 内容落位 ---------- */
  function settle() {
    var main = doc.getElementById("main");
    if (!main) return;
    var kids = Array.prototype.slice.call(main.children);
    kids.forEach(function (el, i) {
      animate(
        el,
        [{ opacity: 0, translate: "-26px 0" }, { opacity: 1, translate: "0 0" }],
        520,
        70 + i * 45,
        "cubic-bezier(.18,.76,.19,1.1)"
      );
    });
  }

  /* ---------- 3. 标题擦出 ---------- */
  var TITLES = ".hero__title, .page-hero h1, .section-head h2, .tl-item h3, .panel__cap";

  function wipe(node, delay) {
    animate(
      node,
      [{ clipPath: "inset(-12% 104% -12% 0)" }, { clipPath: "inset(-12% -4% -12% 0)" }],
      395,
      delay,
      "cubic-bezier(.16,.92,.22,1)"
    );
    animate(
      node,
      [{ translate: "-19px 0" }, { translate: "0 0" }],
      445,
      Math.max(0, (delay || 0) - 4),
      "cubic-bezier(.18,.76,.19,1.1)"
    );
  }

  function initTitles() {
    var nodes = Array.prototype.slice.call(doc.querySelectorAll(TITLES));
    if (!nodes.length) return;
    if (reduce || !("IntersectionObserver" in window)) return;
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          io.unobserve(entry.target);
          wipe(entry.target, 120);
        });
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.2 }
    );
    nodes.forEach(function (n) { io.observe(n); });
  }

  /* ---------- 4. 错峰：给同组 .reveal 递增 --d ---------- */
  function initStagger() {
    var groups = new Map();
    Array.prototype.slice.call(doc.querySelectorAll(".reveal")).forEach(function (el) {
      var p = el.parentElement;
      if (!p) return;
      var i = groups.get(p) || 0;
      groups.set(p, i + 1);
      if (!el.style.getPropertyValue("--d")) {
        el.style.setProperty("--d", Math.min(i, 8) * 55 + "ms");
      }
    });
  }

  /* ---------- 5. 指针视差 ---------- */
  function initParallax() {
    if (reduce) return;
    var nodes = Array.prototype.slice.call(
      doc.querySelectorAll(".hero__art, .hero__text, .page-hero__inner")
    );
    if (!nodes.length) return;

    var sx = new Spring(0, 3.6, 0.79, 0.001);
    var sy = new Spring(0, 3.6, 0.79, 0.001);
    var paint = function () {
      var x = sx.value.toFixed(4), y = sy.value.toFixed(4);
      for (var i = 0; i < nodes.length; i++) {
        nodes[i].style.setProperty("--mx", x);
        nodes[i].style.setProperty("--my", y);
      }
    };
    var wake = runner(function (dt) {
      sx.step(dt); sy.step(dt);
      paint();
      return sx.moving() || sy.moving();
    });

    window.addEventListener(
      "pointermove",
      function (e) {
        if (e.pointerType === "touch") return;
        sx.target = clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1);
        sy.target = clamp((e.clientY / window.innerHeight) * 2 - 1, -1, 1);
        wake();
      },
      { passive: true }
    );
  }

  /* ---------- 6. 阅读进度（弹簧 + 速度倾斜） ---------- */
  function initProgress() {
    if (!doc.body) return;
    var bar = doc.createElement("div");
    bar.className = "hh-progress";
    bar.setAttribute("aria-hidden", "true");
    bar.innerHTML =
      '<i class="hh-progress__fill"></i><i class="hh-progress__cursor"></i>';
    doc.body.appendChild(bar);

    var fill = bar.children[0];
    var cur = bar.children[1];
    var sp = new Spring(0, 3.2, 0.8, 0.0005);

    function target() {
      var h = doc.documentElement.scrollHeight - window.innerHeight;
      return h > 0 ? clamp(window.scrollY / h, 0, 1) : 0;
    }
    var wake = runner(function (dt) {
      var v = sp.step(dt);
      fill.style.transform = "scaleX(" + v.toFixed(4) + ")";
      cur.style.left = (v * 100).toFixed(3) + "%";
      cur.style.setProperty("--lean", clamp(sp.velocity * 1.7, -19, 19).toFixed(2) + "deg");
      return sp.moving();
    });

    var sync = function () { sp.target = target(); wake(); };
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    sp.target = target();
    if (reduce) {
      var v0 = sp.snap(sp.target);
      fill.style.transform = "scaleX(" + v0.toFixed(4) + ")";
      cur.style.left = (v0 * 100).toFixed(3) + "%";
    } else {
      wake();
    }
  }

  /* ---------- 启动 ---------- */
  function init() {
    initStagger();
    initTitles();
    initParallax();
    initProgress();
    gate();
    settle();
    window.addEventListener("pagehide", finishAll);
  }

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", init);
  else init();
})();
