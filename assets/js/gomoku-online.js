/* 联机五子棋：WebSocket 客户端
 * 协议见 server/gomoku_ws.py
 */
(function () {
  "use strict";

  const boardEl = document.getElementById("online-board");
  if (!boardEl) return;

  const WS_PORT = 8082;
  const wsUrl =
    (location.protocol === "https:" ? "wss://" : "ws://") + location.hostname + ":" + WS_PORT;

  const lobby = document.getElementById("online-lobby");
  const game = document.getElementById("online-game");
  const codeInput = document.getElementById("online-code");
  const roomEl = document.getElementById("online-room");
  const statusEl = document.getElementById("online-status");
  const errorEl = document.getElementById("online-error");
  const seatBlack = document.getElementById("online-seat-black");
  const seatWhite = document.getElementById("online-seat-white");
  const createBtn = document.getElementById("online-create");
  const joinBtn = document.getElementById("online-join");
  const restartBtn = document.getElementById("online-restart");
  const leaveBtn = document.getElementById("online-leave");

  let ws = null;
  let myColor = 0; // 1 黑 2 白
  let state = null;
  let board = null;

  const COLOR_NAME = { 1: "黑", 2: "白" };

  function showError(msg) {
    if (!errorEl) return;
    errorEl.textContent = msg || "";
  }

  function setStatus(text, tone) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.dataset.tone = tone || "";
  }

  /* ---------- 连接 ---------- */
  function connect() {
    return new Promise((resolve, reject) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        resolve(ws);
        return;
      }
      let settled = false;
      const socket = new WebSocket(wsUrl);

      socket.addEventListener("open", () => {
        settled = true;
        ws = socket;
        resolve(socket);
      });
      socket.addEventListener("error", () => {
        if (!settled) reject(new Error("连不上联机服务"));
      });
      socket.addEventListener("close", () => {
        if (!settled) {
          reject(new Error("连不上联机服务"));
          return;
        }
        setStatus("连接已断开", "warn");
        if (restartBtn) restartBtn.disabled = true;
      });
      socket.addEventListener("message", (ev) => {
        let msg = null;
        try {
          msg = JSON.parse(ev.data);
        } catch (e) {
          return;
        }
        handle(msg);
      });
    });
  }

  async function send(obj) {
    try {
      const socket = await connect();
      socket.send(JSON.stringify(obj));
    } catch (err) {
      showError(err.message + `（${wsUrl}）`);
    }
  }

  /* 画布刚变可见时尺寸还是 0，必须等一帧后重新量，否则点击会错位 */
  function boardShown() {
    requestAnimationFrame(() => {
      if (board) board.resize();
      setTimeout(() => board && board.resize(), 60);
    });
  }

  /* ---------- 消息处理 ---------- */
  function handle(msg) {
    if (msg.t === "created") {
      if (roomEl) roomEl.textContent = msg.code;
      showError("");
      lobby.hidden = true;
      game.hidden = false;
      boardShown();
      setStatus("等待对手加入…", "wait");
      return;
    }

    if (msg.t === "joined") {
      myColor = msg.color === "white" ? 2 : 1;
      lobby.hidden = true;
      game.hidden = false;
      boardShown();
      if (seatBlack) seatBlack.textContent = "";
      if (seatWhite) seatWhite.textContent = "";
      seatBlack.innerHTML = myColor === 1 ? "<i></i>你（黑）" : "<i></i>对手（黑）";
      seatWhite.innerHTML = myColor === 2 ? "<i></i>你（白）" : "<i></i>对手（白）";
      return;
    }

    if (msg.t === "state") {
      state = msg;
      if (roomEl) roomEl.textContent = msg.code;
      renderBoard();
      renderStatus();
      return;
    }

    if (msg.t === "error") {
      showError(msg.msg || "出错了");
      return;
    }

    if (msg.t === "peer" && msg.event === "left") {
      setStatus("对手离开了房间", "warn");
      if (restartBtn) restartBtn.disabled = true;
    }
  }

  function renderStatus() {
    if (!state) return;
    const { over, winner, turn, players } = state;
    if (restartBtn) restartBtn.disabled = !(players.black && players.white);

    if (over) {
      if (!winner) {
        setStatus("平局", "draw");
      } else if (winner === myColor) {
        setStatus("你赢了！", "win");
      } else {
        setStatus("对手赢了", "lose");
      }
      return;
    }
    if (!players.black || !players.white) {
      setStatus("等待对手加入…", "wait");
      return;
    }
    if (turn === myColor) {
      setStatus("轮到你落子", "you");
    } else {
      setStatus(`等待对手（${COLOR_NAME[turn]}方）落子…`, "them");
    }
  }

  function renderBoard() {
    if (!board || !state) return;
    board.clear();
    for (const m of state.moves || []) {
      board.applyMove(m.x, m.y, m.p === 1 ? 1 : 2);
    }
    board.setOver(!!state.over);
  }

  /* ---------- 棋盘 ---------- */
  function initBoard() {
    if (!window.GomokuBoard) return;
    board = window.GomokuBoard.create(
      boardEl,
      {
        onPlayerMove({ x, y }) {
          send({ t: "move", x, y });
        },
        canPlace() {
          return !!state && !state.over && state.turn === myColor;
        },
      },
      { mode: "manual" }
    );
  }

  /* ---------- 交互 ---------- */
  createBtn.addEventListener("click", async () => {
    showError("");
    await send({ t: "create" });
  });

  joinBtn.addEventListener("click", async () => {
    const code = (codeInput.value || "").trim().toUpperCase();
    if (code.length !== 4) {
      showError("房间号是 4 位");
      return;
    }
    showError("");
    await send({ t: "join", code });
  });

  codeInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") joinBtn.click();
  });

  restartBtn.addEventListener("click", () => send({ t: "restart" }));

  leaveBtn.addEventListener("click", () => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ t: "leave" }));
      ws.close();
    }
    ws = null;
    state = null;
    myColor = 0;
    game.hidden = true;
    lobby.hidden = false;
    if (roomEl) roomEl.textContent = "----";
    showError("");
  });

  // 支持 URL 带房间号：gomoku-online.html?room=ABCD
  const params = new URLSearchParams(location.search);
  const preset = (params.get("room") || "").trim().toUpperCase();
  if (preset && preset.length === 4) {
    codeInput.value = preset;
  }

  initBoard();

  // 从「和实乃里下」切到「联机」时，棋盘刚变可见，需要重新量尺寸
  document.addEventListener("hh:mode", (e) => {
    if (e.detail !== "online") return;
    requestAnimationFrame(() => {
      if (board) board.resize();
    });
  });

  // 供自动化联调读取内部状态
  window.__onlineDebug = {
    get state() {
      return state;
    },
    get color() {
      return myColor;
    },
    send,
  };
})();
