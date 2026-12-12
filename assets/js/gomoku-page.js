/* 摸摸豪斯 · 五子棋页面胶水：连接 Live2D 与棋盘 */
(function () {
  "use strict";

  const stageEl = document.getElementById("minori-stage");
  const canvas = document.getElementById("gomoku-board");
  if (!stageEl || !canvas || !window.MinoriStage || !window.GomokuBoard) return;

  const bubbleEl = document.getElementById("minori-bubble");
  const statusEl = document.getElementById("game-status");
  const restartBtn = document.getElementById("game-restart");
  const undoBtn = document.getElementById("game-undo");
  const metaEl = document.getElementById("game-meta");

  const quoteEl = document.querySelector(".momo__quote");

  // 进场台词：每次打开游戏 / 重新开局都随机换一句
  const QUOTES = [
    "「五子棋我也在休息时间偷偷练过哦！虽然还不太厉害……但每一局我都会全力以赴的，来吧！」",
    "「胜负不重要，重要的是玩得开心嘛！……不过，我还是想赢！」",
    "「我啊，只要认真起来可是很厉害的哦！大概……应该吧？」",
    "「要是赢了，记得夸我一下哦！输了的话……也请夸我一下啦！」",
    "「今天的我状态特别好！应该能下出很漂亮的一手吧？」",
    "「能和你在同一个棋盘上对局，感觉就像一起站上舞台一样！」",
    "「下一手该下哪里呢……唔，光是想想就有点紧张又兴奋！」",
    "「我会努力的！……虽然还不太清楚具体要努力什么啦。」"
  ];
  let quoteIndex = -1;

  function rollQuote() {
    if (!quoteEl || !QUOTES.length) return;
    let next = quoteIndex;
    if (QUOTES.length > 1) {
      while (next === quoteIndex) next = Math.floor(Math.random() * QUOTES.length);
    } else {
      next = 0;
    }
    quoteIndex = next;
    quoteEl.classList.add("is-swapping");
    setTimeout(() => {
      quoteEl.textContent = QUOTES[next];
      quoteEl.classList.remove("is-swapping");
    }, 170);
  }

  let stage = null;
  let moodTimer = 0;
  let bubbleTimer = 0;
  let rounds = 0;

  const LINES = {
    start: ["来下五子棋吧！我先让你先手哦～", "嘿嘿，我可是很认真的哦！"],
    aiMove: ["我下这里！", "嗯……这一步怎么样？", "看我的～", "这里我觉得不错！"],
    playerGood: ["诶，好厉害！", "这步有点难办……", "唔……被你抢先了！"],
    thinking: ["让我想想……", "等一下啦，我在认真思考！"],
    playerWin: [
      "呜……我输啦！不过好开心，再来一局吧！",
      "你好强啊！下次我一定会赢回来的！"
    ],
    aiWin: ["嘿嘿，我赢啦！谢谢你陪我玩～", "这次是我赢咯，再来一局嘛！"],
    draw: ["棋盘都满了呀，那就平局吧！"]
  };

  function say(text, ms) {
    if (!bubbleEl) return;
    bubbleEl.textContent = text;
    bubbleEl.classList.add("show");
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubbleEl.classList.remove("show"), ms || 2600);
  }

  function pick(list) {
    return list[(Math.random() * list.length) | 0];
  }

  function mood(name, ms) {
    if (!stage) return;
    stage.setMood(name);
    clearTimeout(moodTimer);
    moodTimer = setTimeout(() => stage.setMood("normal"), ms || 1600);
  }

  function setStatus(text, tone) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.dataset.tone = tone || "";
  }

  function updateMeta() {
    if (!metaEl) return;
    const lv =
      typeof board !== "undefined" && board && board.getLevel ? LEVEL_NAMES[board.getLevel()] : "普通";
    const tail = lv + "难度";
    metaEl.textContent = rounds ? "已对局 " + rounds + " 局 · " + tail : "你执黑先手 · " + tail;
  }

  rollQuote();

  MinoriStage.mount(stageEl, { view: "bust", interactive: true })
    .then((s) => {
      stage = s;
      say(pick(LINES.start), 3200);
      updateMeta();
    })
    .catch((err) => {
      if (stageEl) {
        stageEl.innerHTML =
          '<p class="momo__stage-error">Live2D 加载失败：' +
          (err && err.message ? err.message : err) +
          "</p>";
      }
    });

  const LEVEL_NAMES = { easy: "简单", normal: "普通", hard: "困难" };
  const LEVEL_LINES = {
    easy: ["那、那我就稍微放松一点咯？", "简单模式吗……我会努力的！"],
    normal: ["普通难度，我可要认真了哦！", "这个难度我还是有信心的！"],
    hard: ["困难模式！我会全力以赴的！", "认真起来的我，可不太好对付哦！"]
  };

  const board = GomokuBoard.create(canvas, {
    onPlayerMove(move) {
      setStatus("实乃里思考中…", "wait");
      if (!move.win && Math.random() < 0.35) {
        say(pick(LINES.playerGood), 2000);
        mood("shy", 1400);
      }
    },
    onThinking(thinking) {
      if (thinking) {
        setStatus("实乃里思考中…", "wait");
        if (Math.random() < 0.3) say(pick(LINES.thinking), 1500);
      }
    },
    onAiMove(move) {
      if (stage) {
        stage.react("body");
      }
      if (!move.win) {
        say(pick(LINES.aiMove), 2000);
        mood("happy", 1200);
      }
      setStatus("轮到你落子", "");
    },
    onEnd(result) {
      rounds += 1;
      updateMeta();
      if (result === "player") {
        setStatus("你赢了！", "win");
        say(pick(LINES.playerWin), 4200);
        if (stage) {
          stage.react("head");
          stage.setMood("shy");
          clearTimeout(moodTimer);
          moodTimer = setTimeout(() => stage.setMood("normal"), 4200);
        }
      } else if (result === "ai") {
        setStatus("实乃里赢了", "lose");
        say(pick(LINES.aiWin), 4200);
        if (stage) {
          stage.react("head");
          stage.setMood("happy");
          clearTimeout(moodTimer);
          moodTimer = setTimeout(() => stage.setMood("normal"), 4200);
        }
      } else {
        setStatus("平局", "");
        say(pick(LINES.draw), 3600);
      }
    },
  });

  // 模式切换：和实乃里下 / 和朋友联机
  const modeBtns = Array.from(document.querySelectorAll(".momo__modes button[data-mode]"));
  if (modeBtns.length) {
    modeBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.getAttribute("data-mode");
        for (const b of modeBtns) {
          const on = b === btn;
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-selected", String(on));
        }
        for (const panel of document.querySelectorAll(".momo__panel")) {
          panel.hidden = panel.getAttribute("data-panel") !== mode;
        }
        // 面板从隐藏变可见后，棋盘要重新量尺寸，否则点击会错位
        document.dispatchEvent(new CustomEvent("hh:mode", { detail: mode }));
      });
    });
  }

  // 互动按钮：每个按钮绑定「一个动作 + 一个表情 + 一句台词」
  const interactEl = document.getElementById("momo-interact");
  const INTERACT_LINES = {
    head: ["诶？我头上有什么吗？", "唔……别一直盯着看啦！"],
    shy: ["诶诶……这么说我会害羞的啦！", "脸、脸有点热……"],
    happy: ["嘿嘿，好开心！", "今天心情特别好！"],
    angry: ["哼——！我可是会生气的哦！", "再这样我要翻脸了啦！"],
    wink: ["眨眼～", "看懂我的意思了吗？"],
    sparkle: ["哇……好厉害！", "眼睛闪闪发光的感觉！"],
    doya: ["哼哼，怎么样？", "这点小事难不倒我啦～"]
  };

  if (interactEl) {
    interactEl.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-act]");
      if (!btn || !stage) return;

      const motion = btn.getAttribute("data-motion");
      const face = btn.getAttribute("data-face");
      const act = btn.getAttribute("data-act");

      // 三种玩法：身体动作 / 纯表情 / 默认摸头反应
      if (motion) stage.playMotion(motion);
      else if (face) stage.playFace(face);
      else stage.react("head");

      say(pick(INTERACT_LINES[act] || ["……"]), 2000);
    });
  }

  // 暴露给自动化测试
  window.__gomoku = board;

  // 难度切换
  const levelBtns = Array.from(document.querySelectorAll(".momo__levels button"));
  function syncMeta() {
    updateMeta();
  }

  levelBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const lv = btn.getAttribute("data-level");
      if (lv === board.getLevel()) return;
      board.setLevel(lv);
      levelBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
      board.reset();
      setStatus("轮到你落子", "");
      syncMeta();
      rollQuote();
      say(pick(LEVEL_LINES[lv]), 2400);
      if (stage) {
        stage.setMood("happy");
        clearTimeout(moodTimer);
        moodTimer = setTimeout(() => stage && stage.setMood("normal"), 1400);
      }
    });
  });

  syncMeta();

  if (restartBtn) {
    restartBtn.addEventListener("click", () => {
      board.reset();
      rollQuote();
      setStatus("轮到你落子", "");
      say("新的一局，请多指教！", 2200);
      if (stage) stage.setMood("happy");
      clearTimeout(moodTimer);
      moodTimer = setTimeout(() => stage && stage.setMood("normal"), 1400);
    });
  }

  if (undoBtn) {
    undoBtn.addEventListener("click", () => {
      const ok = board.undo();
      if (!ok) {
        say("现在还不能悔棋哦～", 1600);
        return;
      }
      setStatus("轮到你落子", "");
      say("好吧好吧，让你一步～", 1800);
    });
  }
})();
