/* 实乃里飞行：点击让实乃里往上飞，穿过管道
 * 纯 Canvas 实现，无依赖。
 */
(function () {
  "use strict";

  const canvas = document.getElementById("flap-canvas");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  const W = 420; // 逻辑宽
  const H = 620; // 逻辑高
  const BIRD_X = 118;
  const BIRD_W = 58;
  const BIRD_H = Math.round((BIRD_W * 173) / 113);
  const HIT_R = 21; // 碰撞半径（比贴图小一圈，手感更宽容）
  const GRAVITY = 1580;
  const FLAP_V = -450;
  const MAX_FALL = 760;
  const PIPE_W = 66;
  const PIPE_SPACING = 228;
  const GROUND_H = 84;

  const BEST_KEY = "hh-flap-best";
  const MUTE_KEY = "hh-flap-mute";

  const ui = {
    score: document.getElementById("flap-score"),
    best: document.getElementById("flap-best"),
    overlay: document.getElementById("flap-overlay"),
    say: document.getElementById("flap-say"),
    mute: document.getElementById("flap-mute"),
  };

  let scale = 1;
  let best = Number(localStorage.getItem(BEST_KEY) || 0);
  let muted = localStorage.getItem(MUTE_KEY) === "1";

  const state = {
    mode: "ready", // ready | playing | over
    y: H * 0.42,
    v: 0,
    rot: 0,
    pipes: [],
    score: 0,
    t: 0,
    speed: 152,
    gap: 186,
    overlap: false,
    claimed: [],
  };

  const sprite = new Image();
  let spriteReady = false;
  sprite.onload = () => {
    spriteReady = true;
  };
  sprite.src = "assets/img/minori-chibi.png";

  /* ---------- 音效 ---------- */
  let ac = null;
  function audio() {
    if (muted) return null;
    if (!ac) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      ac = new Ctx();
    }
    if (ac.state === "suspended") ac.resume();
    return ac;
  }

  function beep(freq, dur, type, gainValue) {
    const a = audio();
    if (!a) return;
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = type || "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(gainValue || 0.05, a.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    osc.connect(gain).connect(a.destination);
    osc.start();
    osc.stop(a.currentTime + dur);
  }

  const sfx = {
    flap: () => beep(520, 0.09, "triangle", 0.04),
    score: () => {
      beep(880, 0.08, "sine", 0.05);
      setTimeout(() => beep(1180, 0.1, "sine", 0.04), 70);
    },
    hit: () => beep(160, 0.3, "sawtooth", 0.07),
  };

  /* ---------- 尺寸 ---------- */
  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = rect.width || 420;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssW * dpr * (H / W));
    scale = (cssW / W) * dpr;
  }

  /* ---------- 状态切换 ---------- */
  function setBest(v) {
    if (v <= best) return;
    best = v;
    localStorage.setItem(BEST_KEY, String(best));
    if (ui.best) ui.best.textContent = String(best);
  }

  function showOverlay(html) {
    if (!ui.overlay) return;
    ui.overlay.innerHTML = html;
    ui.overlay.classList.add("is-on");
    const btn = ui.overlay.querySelector("button");
    if (btn) btn.addEventListener("click", (e) => {
      e.stopPropagation();
      start();
    });
  }

  function hideOverlay() {
    if (ui.overlay) ui.overlay.classList.remove("is-on");
  }

  function say(text) {
    if (!ui.say) return;
    ui.say.textContent = text;
    ui.say.classList.add("show");
    clearTimeout(say._t);
    say._t = setTimeout(() => ui.say.classList.remove("show"), 1800);
  }

  function reset() {
    state.y = H * 0.42;
    state.v = 0;
    state.rot = 0;
    state.pipes = [];
    state.score = 0;
    state.t = 0;
    state.speed = 152;
    state.gap = 186;
    state.claimed = [];
    if (ui.score) ui.score.textContent = "0";
    spawnInitialPipes();
  }

  function start() {
    reset();
    state.mode = "playing";
    hideOverlay();
    flap();
    say("出发——！");
  }

  function gameOver() {
    state.mode = "over";
    sfx.hit();
    setBest(state.score);
    showOverlay(
      '<p class="flap__over-kicker">撞到啦</p>' +
        '<p class="flap__over-score">' +
        state.score +
        "</p>" +
        '<p class="flap__over-best">最高分 ' +
        best +
        "</p>" +
        '<button class="btn btn--primary btn--sm" type="button">再来一次</button>'
    );
    say(
      ["诶诶诶——！", "呜……再来一次嘛！", "这次一定可以的！"][
        (Math.random() * 3) | 0
      ]
    );
  }

  function flap() {
    if (state.mode === "ready") {
      state.mode = "playing";
      hideOverlay();
    }
    if (state.mode !== "playing") return;
    state.v = FLAP_V;
    sfx.flap();
  }

  /* ---------- 管道 ---------- */
  function spawnPipe(x) {
    const margin = 70;
    const minGapTop = margin;
    const maxGapTop = H - GROUND_H - state.gap - margin;
    const gapY = minGapTop + Math.random() * Math.max(10, maxGapTop - minGapTop);
    state.pipes.push({ x, gapY, scored: false });
  }

  function spawnInitialPipes() {
    state.pipes = [];
    spawnPipe(W + 80);
    spawnPipe(W + 80 + PIPE_SPACING);
    spawnPipe(W + 80 + PIPE_SPACING * 2);
  }

  /* ---------- 更新 ---------- */
  function update(dt) {
    state.t += dt;

    if (state.mode !== "playing") {
      state.rot += (0 - state.rot) * Math.min(1, dt * 6);
      return;
    }

    state.v = Math.min(state.v + GRAVITY * dt, MAX_FALL);
    state.y += state.v * dt;

    // 旋转：上升抬头，下落低头
    const targetRot = Math.max(-0.42, Math.min(1.15, state.v / 620));
    state.rot += (targetRot - state.rot) * Math.min(1, dt * 7);

    // 速度随分数缓慢增加
    state.speed = 152 + Math.min(90, state.score * 3.2);
    state.gap = Math.max(140, 186 - state.score * 1.6);

    for (const p of state.pipes) p.x -= state.speed * dt;

    // 出场与计分
    const last = state.pipes[state.pipes.length - 1];
    if (last && last.x < W - PIPE_SPACING) spawnPipe(W + 20);
    if (state.pipes.length && state.pipes[0].x + PIPE_W < -20) state.pipes.shift();

    for (const p of state.pipes) {
      if (!p.scored && p.x + PIPE_W < BIRD_X - HIT_R) {
        p.scored = true;
        state.score += 1;
        if (ui.score) ui.score.textContent = String(state.score);
        sfx.score();
        if (state.score % 5 === 0) {
          say(
            ["状态不错嘛！", "我还能飞！", "保持住哦～"][(Math.random() * 3) | 0]
          );
        }
      }
    }

    // 碰撞
    const groundY = H - GROUND_H;

    // 撞到顶端只是被挡住，不掉命
    if (state.y - HIT_R <= 0) {
      state.y = HIT_R;
      state.v = Math.max(state.v, 0);
    }

    // 落地才算输
    if (state.y + HIT_R >= groundY) {
      state.y = groundY - HIT_R;
      gameOver();
      return;
    }

    for (const p of state.pipes) {
      if (p.x > BIRD_X + HIT_R || p.x + PIPE_W < BIRD_X - HIT_R) continue;
      const top = p.gapY;
      const bottom = p.gapY + state.gap;
      const hitTop = state.y - HIT_R < top;
      const hitBottom = state.y + HIT_R > bottom;
      if (hitTop || hitBottom) {
        gameOver();
        return;
      }
    }
  }

  /* ---------- 绘制 ---------- */
  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    const rr = Math.min(r, w / 2, h / 2);
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#dcf0ff");
    g.addColorStop(0.45, "#eef8ff");
    g.addColorStop(0.75, "#fff2e6");
    g.addColorStop(1, "#ffe6d2");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 云（视差）
    const cloudSeed = [
      [60, 120, 46],
      [240, 80, 34],
      [330, 190, 40],
      [150, 240, 30],
    ];
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    for (let i = 0; i < cloudSeed.length; i++) {
      const [bx, by, r] = cloudSeed[i];
      const x = ((bx - state.t * (16 + i * 6)) % (W + 160) + W + 160) % (W + 160) - 80;
      ctx.beginPath();
      ctx.arc(x, by, r, 0, Math.PI * 2);
      ctx.arc(x + r * 0.85, by + 8, r * 0.75, 0, Math.PI * 2);
      ctx.arc(x - r * 0.9, by + 10, r * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }

    // 远景山丘
    ctx.fillStyle = "rgba(180, 214, 236, 0.55)";
    ctx.beginPath();
    ctx.moveTo(0, H - GROUND_H);
    for (let x = 0; x <= W; x += 20) {
      const y = H - GROUND_H - 40 - Math.sin((x + state.t * 8) / 90) * 16;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();
  }

  function drawPipes() {
    const groundY = H - GROUND_H;
    for (const p of state.pipes) {
      const topH = p.gapY;
      const botY = p.gapY + state.gap;
      const grad = ctx.createLinearGradient(p.x, 0, p.x + PIPE_W, 0);
      grad.addColorStop(0, "#7fd3a0");
      grad.addColorStop(0.45, "#4fb884");
      grad.addColorStop(1, "#3a9a6c");

      ctx.fillStyle = grad;
      roundRect(ctx, p.x, -20, PIPE_W, topH + 20, 14);
      ctx.fill();
      roundRect(ctx, p.x, botY, PIPE_W, groundY - botY + 20, 14);
      ctx.fill();

      // 管口
      ctx.fillStyle = "#61c692";
      roundRect(ctx, p.x - 5, topH - 26, PIPE_W + 10, 26, 10);
      ctx.fill();
      roundRect(ctx, p.x - 5, botY, PIPE_W + 10, 26, 10);
      ctx.fill();

      // 管口高光
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      roundRect(ctx, p.x + 6, topH - 22, 12, 18, 6);
      ctx.fill();
      roundRect(ctx, p.x + 6, botY + 4, 12, 18, 6);
      ctx.fill();
    }
  }

  function drawGround() {
    const y = H - GROUND_H;
    const g = ctx.createLinearGradient(0, y, 0, H);
    g.addColorStop(0, "#ffe7c9");
    g.addColorStop(1, "#f7d3a8");
    ctx.fillStyle = g;
    ctx.fillRect(0, y, W, GROUND_H);

    ctx.fillStyle = "rgba(79, 184, 132, 0.28)";
    const offset = (state.t * state.speed * 0.5) % 40;
    for (let x = -40; x < W + 40; x += 40) {
      ctx.beginPath();
      ctx.arc(x + offset, y + 14, 9, Math.PI, 0);
      ctx.fill();
    }

    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.fillRect(0, y, W, 4);
  }

  function drawBird() {
    const bob = state.mode === "ready" ? Math.sin(state.t * 3) * 6 : 0;
    const y = state.y + bob;

    ctx.save();
    ctx.translate(BIRD_X, y);
    ctx.rotate(state.rot);
    if (spriteReady) {
      ctx.drawImage(sprite, -BIRD_W / 2, -BIRD_H / 2, BIRD_W, BIRD_H);
    } else {
      ctx.fillStyle = "#f7a08a";
      ctx.beginPath();
      ctx.arc(0, 0, HIT_R, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function draw() {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawSky();
    drawPipes();
    drawGround();
    drawBird();
  }

  /* ---------- 主循环 ---------- */
  let last = 0;
  function loop(ts) {
    if (!last) last = ts;
    const dt = Math.min(0.034, (ts - last) / 1000);
    last = ts;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  /* ---------- 输入 ---------- */
  function onPress(e) {
    if (e && e.target && e.target.closest(".flap__overlay button")) return;
    if (state.mode === "over") {
      start();
      return;
    }
    if (state.mode === "ready") start();
    else flap();
  }

  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    onPress(e);
  });

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.code === "ArrowUp" || e.key === " ") {
      if (document.activeElement && document.activeElement.tagName === "BUTTON") return;
      e.preventDefault();
      if (state.mode === "over") start();
      else onPress();
    }
  });

  if (ui.mute) {
    const syncMute = () => {
      ui.mute.setAttribute("aria-pressed", String(muted));
      ui.mute.textContent = muted ? "音效：关" : "音效：开";
    };
    syncMute();
    ui.mute.addEventListener("click", (e) => {
      e.stopPropagation();
      muted = !muted;
      localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
      syncMute();
      if (!muted) sfx.flap();
    });
  }

  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => {
    last = 0;
  });

  /* ---------- 初始化 ---------- */
  resize();
  reset();
  if (ui.best) ui.best.textContent = String(best);
  showOverlay(
    '<p class="flap__over-kicker">准备好了吗</p>' +
      '<p class="flap__hint">点一下屏幕，或者按空格</p>' +
      '<button class="btn btn--primary btn--sm" type="button">开始飞行</button>'
  );
  // 供自动化测试使用
  window.__flapDebug = {
    state,
    start,
    flap,
    setAuto(pilot) {
      if (pilot) {
        state.mode = "playing";
        hideOverlay();
        this._timer = setInterval(() => {
          if (state.mode !== "playing") return;
          const next = state.pipes.find((p) => p.x + PIPE_W > BIRD_X - HIT_R);
          const target = next ? next.gapY + state.gap / 2 : H * 0.45;
          if (state.y > target - 6 && state.v > -40) flap();
        }, 50);
      } else if (this._timer) {
        clearInterval(this._timer);
        this._timer = null;
      }
    },
  };

  requestAnimationFrame(loop);
})();
