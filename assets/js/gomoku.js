/* 五子棋：玩家执黑先手，实乃里执白（AI）
 * 对外暴露 window.GomokuBoard
 */
(function () {
  "use strict";

  const N = 15; // 15×15 标准棋盘
  const EMPTY = 0;
  const BLACK = 1; // 玩家
  const WHITE = 2; // 实乃里

  const DIRS = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];

  /* ---------- 评分：把某一点周围四个方向转成字符串做模式匹配 ---------- */
  const PATTERNS = [
    { re: /11111/, score: 10000000 },
    { re: /011110/, score: 1000000 },
    {
      re: /(011112|211110|10111|11011|11101|0111102|2011110)/,
      score: 100000,
    },
    { re: /(011100|001110|011010|010110)/, score: 12000 },
    { re: /(211100|001112|211010|010112|210110|011012|0110102)/, score: 1500 },
    { re: /(001100|011000|000110)/, score: 900 },
    { re: /(210100|001012|211000|000112)/, score: 250 },
    { re: /(11000|00011|01100|00110|10100|00101)/, score: 120 },
    { re: /1/, score: 12 },
  ];

  function lineString(board, x, y, dx, dy, p) {
    let s = "";
    for (let i = -4; i <= 4; i++) {
      const nx = x + dx * i;
      const ny = y + dy * i;
      // 中心点就是「假设落子」的位置，必须按 p 来算，
      // 否则永远匹配不到 11111，AI 就只会做四不会连五。
      if (i === 0) {
        s += "1";
        continue;
      }
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) {
        s += "2";
        continue;
      }
      const v = board[ny][nx];
      s += v === 0 ? "0" : v === p ? "1" : "2";
    }
    return s;
  }

  function pointScore(board, x, y, p) {
    let total = 0;
    for (const [dx, dy] of DIRS) {
      const s = lineString(board, x, y, dx, dy, p);
      let best = 0;
      for (const { re, score } of PATTERNS) {
        if (re.test(s)) {
          best = score;
          break;
        }
      }
      total += best;
    }
    return total;
  }

  function inRange(board, x, y, r) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < N && ny < N && board[ny][nx] !== 0) return true;
      }
    }
    return false;
  }

  /* ---------- AI 选点 ---------- */
  function centerBonus(x, y) {
    return (7 - Math.abs(x - 7)) * 2 + (7 - Math.abs(y - 7)) * 2;
  }

  // 收集所有「附近有子」的空点，并按启发式打分排序
  function candidates(board, me, radius) {
    const opp = me === WHITE ? BLACK : WHITE;
    const list = [];
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (board[y][x] !== 0) continue;
        if (!inRange(board, x, y, radius)) continue;
        const attack = pointScore(board, x, y, me);
        const defend = pointScore(board, x, y, opp);
        list.push({
          x,
          y,
          attack,
          defend,
          value: attack * 1.05 + defend * 0.95 + centerBonus(x, y),
        });
      }
    }
    list.sort((a, b) => b.value - a.value);
    return list;
  }

  // 某一方的「最强一手」有多大
  function bestValue(board, p, limit) {
    let best = 0;
    for (const m of candidates(board, p, 2).slice(0, limit)) {
      if (m.value > best) best = m.value;
    }
    return best;
  }

  /* 困难：一轮预判——落子后看对手最好的一手、以及自己后续的威胁 */
  function chooseHard(board, me) {
    const pool = candidates(board, me, 2).slice(0, 12);
    if (!pool.length) return { x: 7, y: 7 };

    // 能直接连五就下
    const instantWin = pool.find((m) => m.attack >= 10000000);
    if (instantWin) return { x: instantWin.x, y: instantWin.y };

    // 对手能连五必须堵
    const mustBlock = pool.find((m) => m.defend >= 10000000);
    if (mustBlock) return { x: mustBlock.x, y: mustBlock.y };

    let best = null;
    for (const m of pool) {
      board[m.y][m.x] = me;

      // 对手在我这一手之后的最佳反击
      const oppBest = bestValue(board, me === WHITE ? BLACK : WHITE, 10);
      // 我下一手还能形成多大威胁
      const myNext = bestValue(board, me, 8);

      board[m.y][m.x] = 0;

      const score = m.attack * 1.0 + myNext * 0.55 - oppBest * 0.9 + centerBonus(m.x, m.y);
      if (!best || score > best.score) {
        best = { x: m.x, y: m.y, score };
      }
    }
    return best;
  }

  /* 简单：会连自己的子，但经常漏防 */
  function chooseEasy(board, me) {
    const opp = me === WHITE ? BLACK : WHITE;

    // 自己能连五当然要下
    const win = candidates(board, me, 2).find((m) => m.attack >= 10000000);
    if (win) return win;

    // 一半概率才想起来堵对手的连五
    const block = candidates(board, me, 2).find((m) => m.defend >= 10000000);
    if (block && Math.random() < 0.55) return block;

    const pool = candidates(board, me, 2).slice(0, 10);
    if (!pool.length) return { x: 7, y: 7 };
    const pick = pool[Math.floor(Math.random() * Math.min(pool.length, 6))];
    return pick;
  }

  /* 普通：纯启发式，攻守均衡 */
  function chooseNormal(board, me) {
    const pool = candidates(board, me, 2);
    if (!pool.length) return { x: 7, y: 7 };

    // 能连五必须先连五，不能因为随机而放过
    const win = pool.find((m) => m.attack >= 10000000);
    if (win) return win;

    // 对手要连五也必须堵
    const block = pool.find((m) => m.defend >= 10000000);
    if (block) return block;

    // 其余在前三名里随机，避免每局一模一样
    const top = pool.slice(0, 3);
    return top[Math.floor(Math.random() * top.length)];
  }

  function chooseMove(board, me, level) {
    if (level === "easy") return chooseEasy(board, me);
    if (level === "hard") return chooseHard(board, me);
    return chooseNormal(board, me);
  }

  function winnerAt(board, x, y) {
    const p = board[y][x];
    if (!p) return false;
    for (const [dx, dy] of DIRS) {
      let count = 1;
      for (const sign of [1, -1]) {
        let nx = x + dx * sign;
        let ny = y + dy * sign;
        while (nx >= 0 && ny >= 0 && nx < N && ny < N && board[ny][nx] === p) {
          count++;
          nx += dx * sign;
          ny += dy * sign;
        }
      }
      if (count >= 5) return true;
    }
    return false;
  }

  /* ---------- 棋盘渲染与交互 ---------- */
  function create(canvas, handlers, options) {
    const opts = options || {};
    // 联机模式：落子完全由外层（服务器）决定，本地不跑 AI
    const manual = opts.mode === "manual";
    const ctx = canvas.getContext("2d");
    let level = opts.level || "normal";
    let board = [];
    let history = [];
    let turn = BLACK;
    let over = false;
    let last = null;
    let hover = null;
    let busy = false;
    let cell = 0;
    let pad = 0;
    let size = 0;

    function reset() {
      board = Array.from({ length: N }, () => new Array(N).fill(EMPTY));
      history = [];
      turn = BLACK;
      over = false;
      last = null;
      hover = null;
      busy = false;
      draw();
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const px = Math.max(240, Math.round(rect.width || 0));
      // 尺寸没变就别重设，否则 ResizeObserver 会自己触发自己
      if (px === size && canvas.width === Math.round(px * dpr)) return;
      canvas.width = Math.round(px * dpr);
      canvas.height = Math.round(px * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      size = px;
      pad = px * 0.05;
      cell = (px - pad * 2) / (N - 1);
      draw();
    }

    function pos(i) {
      return pad + i * cell;
    }

    function draw() {
      const w = size;
      ctx.clearRect(0, 0, w, w);

      // 棋盘底色
      const g = ctx.createLinearGradient(0, 0, w, w);
      g.addColorStop(0, "#ffe9cf");
      g.addColorStop(0.55, "#fbd7b4");
      g.addColorStop(1, "#f3c79b");
      ctx.fillStyle = g;
      roundRect(ctx, 0, 0, w, w, w * 0.045);
      ctx.fill();

      // 网格
      ctx.strokeStyle = "rgba(139, 92, 54, 0.45)";
      ctx.lineWidth = Math.max(1, w / 640);
      ctx.beginPath();
      for (let i = 0; i < N; i++) {
        ctx.moveTo(pos(0), pos(i));
        ctx.lineTo(pos(N - 1), pos(i));
        ctx.moveTo(pos(i), pos(0));
        ctx.lineTo(pos(i), pos(N - 1));
      }
      ctx.stroke();

      // 星位
      ctx.fillStyle = "rgba(120, 76, 40, 0.6)";
      const stars = [
        [3, 3],
        [11, 3],
        [3, 11],
        [11, 11],
        [7, 7],
      ];
      for (const [sx, sy] of stars) {
        ctx.beginPath();
        ctx.arc(pos(sx), pos(sy), Math.max(2, w / 190), 0, Math.PI * 2);
        ctx.fill();
      }

      // 悬停预览
      if (hover && !over && !busy && board[hover.y][hover.x] === EMPTY && turn === BLACK) {
        ctx.globalAlpha = 0.28;
        drawStone(hover.x, hover.y, BLACK);
        ctx.globalAlpha = 1;
      }

      // 棋子
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          if (board[y][x]) drawStone(x, y, board[y][x]);
        }
      }

      // 最后一手标记
      if (last) {
        ctx.strokeStyle = "#f4785f";
        ctx.lineWidth = Math.max(2, w / 260);
        ctx.beginPath();
        ctx.arc(pos(last.x), pos(last.y), cell * 0.42, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    function drawStone(x, y, color) {
      const cx = pos(x);
      const cy = pos(y);
      const r = cell * 0.42;
      const grad = ctx.createRadialGradient(
        cx - r * 0.35,
        cy - r * 0.4,
        r * 0.15,
        cx,
        cy,
        r
      );
      if (color === BLACK) {
        grad.addColorStop(0, "#6d6a7d");
        grad.addColorStop(0.45, "#33304a");
        grad.addColorStop(1, "#14121f");
      } else {
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.6, "#f4f1fb");
        grad.addColorStop(1, "#d9d3e8");
      }
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.shadowColor = "rgba(70, 45, 30, 0.35)";
      ctx.shadowBlur = r * 0.5;
      ctx.shadowOffsetY = r * 0.18;
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      if (color === WHITE) {
        ctx.strokeStyle = "rgba(160, 150, 180, 0.5)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    function roundRect(c, x, y, w, h, r) {
      c.beginPath();
      c.moveTo(x + r, y);
      c.arcTo(x + w, y, x + w, y + h, r);
      c.arcTo(x + w, y + h, x, y + h, r);
      c.arcTo(x, y + h, x, y, r);
      c.arcTo(x, y, x + w, y, r);
      c.closePath();
    }

    function locate(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const x = Math.round((px - pad) / cell);
      const y = Math.round((py - pad) / cell);
      if (x < 0 || y < 0 || x >= N || y >= N) return null;
      const dx = px - pos(x);
      const dy = py - pos(y);
      if (Math.hypot(dx, dy) > cell * 0.62) return null;
      return { x, y };
    }

    function place(x, y, p) {
      board[y][x] = p;
      history.push({ x, y, p });
      last = { x, y };
      draw();
      return winnerAt(board, x, y);
    }

    function full() {
      return board.every((row) => row.every((v) => v !== EMPTY));
    }

    function playerMove(x, y) {
      if (manual) {
        if (over) return;
        if (board[y][x] !== EMPTY) return;
        if (handlers.canPlace && !handlers.canPlace(x, y)) return;
        handlers.onPlayerMove({ x, y });
        return;
      }
      if (over || busy || turn !== BLACK) return;
      if (board[y][x] !== EMPTY) return;

      const win = place(x, y, BLACK);
      turn = WHITE;
      handlers.onPlayerMove({ x, y, win });
      if (win) {
        over = true;
        handlers.onEnd("player");
        return;
      }
      if (full()) {
        over = true;
        handlers.onEnd("draw");
        return;
      }
      aiTurn();
    }

    function aiTurn() {
      busy = true;
      handlers.onThinking(true);
      setTimeout(() => {
        const move = chooseMove(board, WHITE, level);
        const win = place(move.x, move.y, WHITE);
        busy = false;
        turn = BLACK;
        handlers.onThinking(false);
        handlers.onAiMove({ x: move.x, y: move.y, win });
        if (win) {
          over = true;
          handlers.onEnd("ai");
          return;
        }
        if (full()) {
          over = true;
          handlers.onEnd("draw");
        }
      }, 420 + Math.random() * 380);
    }

    canvas.addEventListener("pointerdown", (e) => {
      const p = locate(e.clientX, e.clientY);
      if (p) playerMove(p.x, p.y);
    });

    // 触摸/无鼠标设备也能用
    canvas.style.touchAction = "manipulation";

    canvas.addEventListener("pointermove", (e) => {
      const p = locate(e.clientX, e.clientY);
      const changed = (!p && hover) || (p && (!hover || p.x !== hover.x || p.y !== hover.y));
      hover = p;
      if (changed) draw();
    });

    canvas.addEventListener("pointerleave", () => {
      if (hover) {
        hover = null;
        draw();
      }
    });

    // 撤销一轮（玩家 + 实乃里各一手）
    const undo = () => {
      if (busy || over || history.length === 0) return false;
      // 若最后一步是 AI 的，撤两步；否则撤一步
      let steps = 0;
      const lastMove = history[history.length - 1];
      if (lastMove.p === WHITE) steps = 2;
      else steps = 1;
      steps = Math.min(steps, history.length);
      for (let i = 0; i < steps; i++) {
        const m = history.pop();
        board[m.y][m.x] = EMPTY;
      }
      last = history.length ? { x: history[history.length - 1].x, y: history[history.length - 1].y } : null;
      turn = BLACK;
      over = false;
      hover = null;
      draw();
      return true;
    };

    window.addEventListener("resize", resize);
    reset();
    resize();

    return {
      reset,
      undo,
      setLevel(next) {
        if (["easy", "normal", "hard"].includes(next)) level = next;
      },
      getLevel: () => level,
      resize,
      isOver: () => over,
      historyLength: () => history.length,
      // 联机用：外部落子 / 重置棋盘 / 设定是否结束
      applyMove(x, y, p) {
        if (x < 0 || y < 0 || x >= N || y >= N) return null;
        if (board[y][x] !== EMPTY) return null;
        return place(x, y, p);
      },
      clear() {
        board = Array.from({ length: N }, () => new Array(N).fill(EMPTY));
        history = [];
        last = null;
        over = false;
        turn = BLACK;
        draw();
      },
      setOver(value) {
        over = !!value;
      },
      // 供自动化测试读取棋盘
      debug: () => board.map((row) => row.slice()),
      // 供自动化测试构造局面：1=黑 2=白 .=空
      debugSet(rows) {
        board = rows.map((r) =>
          r.split("").map((ch) => (ch === "1" ? BLACK : ch === "2" ? WHITE : EMPTY))
        );
        history = [];
        last = null;
        over = false;
        turn = BLACK;
        draw();
      },
      debugChoose(p) {
        return chooseMove(board, p, level);
      },
    };
  }

  window.GomokuBoard = { create, N };
})();
