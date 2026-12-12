/* 斗地主（3 人联机 / 人机）：WebSocket 客户端
 * 协议见 server/doudizhu_ws.py
 */
(function () {
  "use strict";

  const tableEl = document.getElementById("ddz-table");
  if (!tableEl) return;

  const WS_PORT = 8083;
  const wsUrl =
    (location.protocol === "https:" ? "wss://" : "ws://") + location.hostname + ":" + WS_PORT;

  const SUITS = ["♠", "♥", "♣", "♦"];
  const RANKS = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"];

  const $ = (sel, root) => (root || document).querySelector(sel);

  const lobby = $("#ddz-lobby");
  const roomEl = $("#ddz-room");
  const statusEl = $("#ddz-status");
  const codeInput = $("#ddz-code");
  const errorEl = $("#ddz-error");
  const bottomEl = $("#ddz-bottom");
  const handEl = $("#ddz-hand");
  const controlEl = $("#ddz-control");
  const bidBox = $("#ddz-bid");
  const actionBox = $("#ddz-actions");
  const readyBtn = $("#ddz-ready");
  const clockEl = $("#ddz-clock");
  const clockFill = $("#ddz-clockfill");
  const clockNum = $("#ddz-clocknum");
  const timerEl = $("#ddz-timer");
  const timerNum = $("#ddz-timernum");
  const actorEl = $("#ddz-actor");
  const resultEl = $("#ddz-result");
  const resultTitle = $("#ddz-result-title");
  const resultSub = $("#ddz-result-sub");

  const seatLeft = $("#ddz-seat-left");
  const seatRight = $("#ddz-seat-right");
  const seatMine = $("#ddz-seat-mine");

  let ws = null;
  let mySeat = -1;
  let hand = [];
  let picked = new Set();
  let phase = "lobby";
  let counts = [0, 0, 0];
  let landlord = null;
  let turn = null;
  let bottom = [];
  let lastCombo = null;
  let lastSeat = null;
  let myPlays = 0;
  let seatInfo = [];
  let deadline = 0;
  let clockTimer = null;

  const lastPlays = [null, null, null]; // 每个座位最近出的牌；null 表示没出/已清

  /* ---------- 连接 ---------- */
  function connect() {
    return new Promise((resolve, reject) => {
      if (ws && ws.readyState === WebSocket.OPEN) return resolve(ws);
      let settled = false;
      const sock = new WebSocket(wsUrl);
      sock.addEventListener("open", () => {
        settled = true;
        ws = sock;
        resolve(sock);
      });
      sock.addEventListener("error", () => {
        if (!settled) reject(new Error("连不上斗地主服务"));
      });
      sock.addEventListener("close", () => {
        if (!settled) return reject(new Error("连不上斗地主服务"));
        setStatus("连接已断开");
      });
      sock.addEventListener("message", (ev) => {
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
      const sock = await connect();
      sock.send(JSON.stringify(obj));
    } catch (err) {
      showError(err.message + `（${wsUrl}）`);
    }
  }

  const showError = (msg) => {
    if (errorEl) errorEl.textContent = msg || "";
  };
  const setStatus = (text) => {
    if (statusEl) statusEl.textContent = text;
  };

  /* ---------- 音效 ---------- */
  let audioCtx = null;
  function sfx(kind) {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const map = {
        pick: [660, 0.05, "square", 0.03],
        play: [520, 0.09, "triangle", 0.05],
        other: [380, 0.06, "sine", 0.03],
        pass: [260, 0.08, "sine", 0.03],
        win: [880, 0.25, "sine", 0.06],
        lose: [200, 0.3, "sawtooth", 0.04],
      };
      const [freq, dur, type, gainV] = map[kind] || map.pick;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(gainV, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + dur);
    } catch (e) {
      /* 忽略 */
    }
  }

  /* ---------- 牌面 ---------- */
  function cardValue(cid) {
    if (cid === 52) return 16;
    if (cid === 53) return 17;
    return (cid % 13) + 3;
  }

  function cardEl(cid, opts) {
    const el = document.createElement(opts && opts.button ? "button" : "div");
    el.className = "ddz-card";
    if (opts && opts.button) {
      el.type = "button";
      el.dataset.card = String(cid);
    }
    if (cid === 52 || cid === 53) {
      const big = cid === 53;
      el.classList.add("ddz-card--joker");
      el.innerHTML = `<span class="ddz-card__corner"><b>${big ? "大" : "小"}</b><i>王</i></span>
        <span class="ddz-card__pip">王</span>`;
      if (big) el.classList.add("ddz-card--red");
    } else {
      const suit = SUITS[Math.floor(cid / 13)];
      const rank = RANKS[cid % 13];
      const red = suit === "♥" || suit === "♦";
      el.innerHTML = `<span class="ddz-card__corner"><b>${rank}</b><i>${suit}</i></span>
        <span class="ddz-card__pip">${suit}</span>`;
      if (red) el.classList.add("ddz-card--red");
    }
    return el;
  }

  /* ---------- 座位渲染 ---------- */
  function relSeat(diff) {
    return (mySeat + diff + 3) % 3;
  }

  function seatName(seat) {
    if (seat === mySeat) return "你";
    return seat === relSeat(1) ? "右家" : "左家";
  }

  function paintSeat(root, seat) {
    if (!root || seat < 0) return;
    const info = seatInfo[seat] || {};
    const name = seatName(seat);
    const count = counts[seat] || 0;
    $( '[data-avatar]', root).textContent = name.slice(0, 1);
    $("[data-name]", root).textContent =
      name + (landlord === seat ? "（地主）" : "");
    $("[data-count]", root).textContent =
      phase === "play" || phase === "over" || phase === "bid"
        ? `${count} 张`
        : info.ready
          ? "已准备"
          : info.online
            ? "在线"
            : "空位";
    root.classList.toggle("is-turn", turn === seat && phase !== "lobby");
    root.classList.toggle("is-landlord", landlord === seat);
    root.style.setProperty(
      "--seat-color",
      seat === 0 ? "#f4785f" : seat === 1 ? "#5fb8e8" : "#8a7ce0"
    );
  }

  function setActor(text) {
    if (!actorEl) return;
    actorEl.textContent = text || "";
  }

  function renderSeats() {
    paintSeat(seatLeft, relSeat(2));
    paintSeat(seatRight, relSeat(1));
    paintSeat(seatMine, mySeat);
  }

  function playZoneFor(seat) {
    if (seat === mySeat) return $("#ddz-play-mine");
    return $(`[data-play]`, seat === relSeat(2) ? seatLeft : seatRight);
  }

  function renderPlayZone(seat) {
    const zone = playZoneFor(seat);
    if (!zone) return;
    zone.innerHTML = "";
    const cards = lastPlays[seat];
    if (cards === null) return;
    if (cards === "pass") {
      const tag = document.createElement("span");
      tag.className = "ddz__pass";
      tag.textContent = "不要";
      zone.appendChild(tag);
      return;
    }
    const row = document.createElement("div");
    row.className = "ddz__playcards";
    cards.forEach((cid, i) => {
      const el = cardEl(cid);
      el.style.animationDelay = i * 25 + "ms";
      row.appendChild(el);
    });
    zone.appendChild(row);
  }

  function renderAllZones() {
    renderPlayZone(relSeat(2));
    renderPlayZone(relSeat(1));
    renderPlayZone(mySeat);
  }

  /* ---------- 手牌：选牌只切 class，不重渲染（避免抖动） ---------- */
  /** 手牌展示顺序：小牌在左、大牌在右（同点数按花色稳定排列） */
  function sortedHand() {
    return hand.slice().sort((a, b) => {
      const d = cardValue(a) - cardValue(b);
      return d !== 0 ? d : a - b;
    });
  }

  // 拖选：按下第一张时决定「选中」还是「取消」，随后划过的手牌都跟随
  let dragging = false;
  let dragSelect = true;

  function applyPick(el, cid) {
    const el2 = el || handEl.querySelector(`[data-card="${cid}"]`);
    if (!el2) return;
    if (dragSelect) {
      if (!picked.has(cid)) {
        picked.add(cid);
        el2.classList.add("is-picked");
        sfx("pick");
      }
    } else if (picked.has(cid)) {
      picked.delete(cid);
      el2.classList.remove("is-picked");
    }
  }

  function renderHand() {
    handEl.innerHTML = "";
    const cards = sortedHand();
    cards.forEach((cid, i) => {
      const el = cardEl(cid, { button: true });
      el.style.animationDelay = Math.min(i * 16, 320) + "ms";
      if (picked.has(cid)) el.classList.add("is-picked");
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        dragging = true;
        dragSelect = !picked.has(cid);
        applyPick(el, cid);
      });
      el.addEventListener("pointerenter", () => {
        if (dragging) applyPick(el, cid);
      });
      handEl.appendChild(el);
    });
    if (mySeat >= 0) counts[mySeat] = hand.length;
    renderSeats();
  }

  document.addEventListener("pointerup", () => {
    dragging = false;
  });

  function renderBottom(reveal) {
    bottomEl.innerHTML = "";
    if (!bottom || !bottom.length) {
      bottomEl.hidden = true;
      return;
    }
    bottomEl.hidden = false;
    bottom.forEach((cid) => {
      const el = cardEl(cid);
      if (!reveal) el.classList.add("ddz-card--back");
      bottomEl.appendChild(el);
    });
  }

  /* ---------- 倒计时 ---------- */
  function startClock(ms) {
    deadline = ms || 0;
    if (clockTimer) clearInterval(clockTimer);
    if (!deadline) {
      clockEl.hidden = true;
      return;
    }
    clockEl.hidden = false;
    const total = 20000;
    const tick = () => {
      const left = Math.max(0, deadline - Date.now());
      const secs = Math.ceil(left / 1000);
      clockNum.textContent = String(secs);
      if (timerNum) timerNum.textContent = String(secs);
      const pct = Math.max(0, Math.min(1, left / total));
      clockFill.style.width = (pct * 100).toFixed(1) + "%";
      clockEl.classList.toggle("is-urgent", left <= 5000);
      if (timerEl) timerEl.classList.toggle("is-urgent", left <= 5000);
      if (left <= 0) {
        clearInterval(clockTimer);
        clockNum.textContent = "0";
        if (timerNum) timerNum.textContent = "0";
      }
    };
    tick();
    clockTimer = setInterval(tick, 200);
  }

  function stopClock() {
    if (clockTimer) clearInterval(clockTimer);
    clockEl.hidden = true;
  }

  /* ---------- 消息 ---------- */
  function handle(msg) {
    if (msg.t === "created" || msg.t === "joined") {
      mySeat = msg.seat;
      if (roomEl) roomEl.textContent = msg.code;
      lobby.hidden = true;
      tableEl.hidden = false;
      if (msg.t === "joined") setStatus(`已加入，你是 ${seatName(mySeat)}`);
      renderSeats();
      return;
    }

    if (msg.t === "lobby") {
      phase = msg.phase;
      mySeat = msg.you;
      seatInfo = msg.seats;
      if (roomEl) roomEl.textContent = msg.code;
      lobby.hidden = true;
      tableEl.hidden = false;
      const readyCount = msg.seats.filter((s) => s.ready).length;
      const onlineCount = msg.seats.filter((s) => s.online).length;
      if (phase === "lobby") {
        setStatus(`已入座 ${onlineCount}/3 · 已准备 ${readyCount}/3`);
        readyBtn.hidden = false;
        readyBtn.disabled = false;
        readyBtn.textContent = "准备";
        stopClock();
      }
      renderSeats();
      return;
    }

    if (msg.t === "bid_start") {
      phase = "bid";
      hideResult();
      document.body.classList.add("is-playing");
      hand = msg.hand.slice();
      picked.clear();
      counts = [17, 17, 17];
      landlord = null;
      bottom = [];
      lastPlays[0] = lastPlays[1] = lastPlays[2] = null;
      renderAllZones();
      renderBottom(false);
      renderHand();
      readyBtn.hidden = true;
      controlEl.hidden = true;
      setStatus("开始叫地主");
      return;
    }

    if (msg.t === "bid_turn") {
      turn = msg.seat;
      renderSeats();
      startClock(msg.deadline);
      const mine = msg.seat === mySeat;
      controlEl.hidden = !mine;
      bidBox.hidden = !mine;
      actionBox.hidden = true;
      setStatus(mine ? "轮到你抢地主" : `等待${seatName(msg.seat)}抢地主…`);
      setActor(mine ? "你 · 叫地主" : `${seatName(msg.seat)} · 叫地主`);
      return;
    }

    if (msg.t === "play_start") {
      phase = "play";
      landlord = msg.landlord;
      turn = msg.turn;
      bottom = msg.bottom.slice();
      counts = msg.counts.slice();
      picked.clear();
      lastPlays[0] = lastPlays[1] = lastPlays[2] = null;
      renderAllZones();
      renderBottom(true);
      renderSeats();
      bidBox.hidden = true;
      startClock(msg.deadline);
      updateControls();
      if (landlord !== mySeat) {
        setStatus(`地主是${seatName(landlord)}，等他先出`);
      }
      return;
    }

    if (msg.t === "hand") {
      hand = msg.cards.slice();
      picked.clear();
      renderHand();
      return;
    }

    if (msg.t === "played") {
      counts = msg.counts.slice();
      turn = msg.turn;
      lastCombo = msg.combo;
      lastSeat = msg.seat;
      lastPlays[msg.seat] = msg.cards.slice();
      if (msg.seat === mySeat) {
        myPlays += 1;
        const used = new Set(msg.cards);
        hand = hand.filter((cid) => !used.has(cid));
        picked.clear();
        renderHand();
      } else {
        renderSeats();
      }
      renderPlayZone(msg.seat);
      startClock(msg.deadline);
      sfx(msg.seat === mySeat ? "play" : "other");
      setStatus(
        msg.seat === mySeat ? "出牌成功" : `${seatName(msg.seat)} 出了 ${comboName(msg.combo)}`
      );
      updateControls();
      return;
    }

    if (msg.t === "passed") {
      turn = msg.turn;
      lastPlays[msg.seat] = "pass";
      renderPlayZone(msg.seat);
      renderSeats();
      startClock(msg.deadline);
      sfx("pass");
      setStatus(`${seatName(msg.seat)} 不要`);
      updateControls();
      return;
    }

    if (msg.t === "free") {
      turn = msg.seat;
      lastCombo = null;
      lastSeat = null;
      lastPlays[0] = lastPlays[1] = lastPlays[2] = null;
      renderAllZones();
      renderSeats();
      startClock(msg.deadline);
      setStatus(msg.seat === mySeat ? "新一轮，你先出" : `${seatName(msg.seat)} 重新出牌`);
      updateControls();
      return;
    }

    if (msg.t === "turn") {
      turn = msg.seat;
      if (msg.counts) counts = msg.counts.slice();
      renderSeats();
      startClock(msg.deadline);
      setStatus(msg.seat === mySeat ? "轮到你出牌" : `等待${seatName(msg.seat)}出牌…`);
      setActor(msg.seat === mySeat ? "你 · 出牌" : `${seatName(msg.seat)} · 出牌`);
      updateControls();
      return;
    }

    if (msg.t === "over") {
      phase = "over";
      landlord = msg.landlord;
      turn = null;
      stopClock();
      const iWin =
        (msg.winner === "landlord" && landlord === mySeat) ||
        (msg.winner === "farmer" && landlord !== mySeat);
      sfx(iWin ? "win" : "lose");
      setStatus(iWin ? "🎉 你赢了！" : "这局输了");
      bidBox.hidden = true;
      actionBox.hidden = true;
      controlEl.hidden = true;
      readyBtn.hidden = true;
      renderSeats();
      showResult(iWin, msg);
      return;
    }

    if (msg.t === "error") {
      showError(msg.msg || "出错了");
      if (msg.kind === "play" || msg.kind === "pass") updateControls();
      return;
    }

    if (msg.t === "peer" && msg.event === "left") {
      setStatus("有人离开了房间");
      return;
    }
  }

  function showResult(win, msg) {
    if (!resultEl) return;
    const iAmLandlord = landlord === mySeat;
    resultEl.hidden = false;
    resultEl.classList.toggle("is-win", !!win);
    resultEl.classList.toggle("is-lose", !win);
    if (resultTitle) resultTitle.textContent = win ? "胜 利" : "失 败";
    if (resultSub) {
      const who = msg.winner === "landlord" ? "地主" : "农民";
      resultSub.textContent = `${who}获胜 · 你是${iAmLandlord ? "地主" : "农民"}`;
    }
  }

  function hideResult() {
    if (resultEl) resultEl.hidden = true;
  }

  function comboName(combo) {
    const map = {
      single: "单张",
      pair: "对子",
      trio: "三张",
      trio1: "三带一",
      trio2: "三带二",
      straight: "顺子",
      dstraight: "连对",
      plane: "飞机",
      plane1: "飞机带单",
      four2: "四带二",
      bomb: "炸弹",
      rocket: "王炸",
    };
    return (combo && map[combo.type]) || "牌";
  }

  function updateControls() {
    const mine = phase === "play" && turn === mySeat;
    controlEl.hidden = !mine;
    actionBox.hidden = !mine;
    bidBox.hidden = true;
    if (mine) setStatus("轮到你出牌");
  }

  /* ---------- 提示 ---------- */
  function findHint() {
    if (!hand.length) return null;
    const asc = hand.slice().sort((a, b) => cardValue(a) - cardValue(b));
    const free = !lastCombo || lastSeat === mySeat;
    if (free) return [asc[0]];

    const kind = lastCombo.type;
    const main = lastCombo.main;
    if (kind === "single") {
      const hit = asc.find((c) => cardValue(c) > main);
      return hit ? [hit] : null;
    }
    if (kind === "pair") {
      const groups = {};
      for (const c of asc) (groups[cardValue(c)] = groups[cardValue(c)] || []).push(c);
      for (const v of Object.keys(groups).map(Number).sort((a, b) => a - b)) {
        if (v > main && groups[v].length >= 2) return groups[v].slice(0, 2);
      }
      return null;
    }
    return null;
  }

  /* ---------- 交互 ---------- */
  $("#ddz-solo").addEventListener("click", () => {
    showError("");
    send({ t: "create", bots: 2 });
  });

  $("#ddz-create").addEventListener("click", () => {
    showError("");
    send({ t: "create" });
  });

  $("#ddz-join").addEventListener("click", () => {
    const code = (codeInput.value || "").trim().toUpperCase();
    if (code.length !== 4) return showError("房间号是 4 位");
    showError("");
    send({ t: "join", code });
  });

  codeInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") $("#ddz-join").click();
  });

  readyBtn.addEventListener("click", () => {
    readyBtn.disabled = true;
    readyBtn.textContent = "已准备";
    if (phase === "over") {
      phase = "lobby";
      send({ t: "again" });
      setTimeout(() => send({ t: "ready", value: true }), 120);
      return;
    }
    send({ t: "ready", value: true });
  });

  $("#ddz-grab").addEventListener("click", () => send({ t: "bid", grab: true }));
  $("#ddz-nograb").addEventListener("click", () => send({ t: "bid", grab: false }));

  $("#ddz-play").addEventListener("click", () => {
    if (!picked.size) return showError("先选牌");
    showError("");
    send({ t: "play", cards: Array.from(picked) });
  });

  $("#ddz-pass").addEventListener("click", () => {
    showError("");
    send({ t: "pass" });
  });

  $("#ddz-hint").addEventListener("click", () => {
    const pick = findHint();
    if (!pick || !pick.length) {
      showError("没有能压过的牌，点「不要」吧");
      return;
    }
    picked.clear();
    for (const cid of pick) picked.add(cid);
    showError("");
    renderHand();
  });

  $("#ddz-clear").addEventListener("click", () => {
    picked.clear();
    renderHand();
    showError("");
  });

  $("#ddz-result-again").addEventListener("click", () => {
    hideResult();
    phase = "lobby";
    send({ t: "again" });
    setTimeout(() => send({ t: "ready", value: true }), 120);
  });

  $("#ddz-result-leave").addEventListener("click", () => {
    hideResult();
    $("#ddz-leave").click();
  });

  $("#ddz-leave").addEventListener("click", () => {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: "leave" }));
    ws = null;
    mySeat = -1;
    phase = "lobby";
    document.body.classList.remove("is-playing");
    tableEl.hidden = true;
    lobby.hidden = false;
    hand = [];
    picked.clear();
    stopClock();
    if (roomEl) roomEl.textContent = "----";
    showError("");
  });

  // 调试/自动化用
  window.__ddzDebug = {
    get picked() {
      return Array.from(picked);
    },
    get hand() {
      return hand.slice();
    },
    get phase() {
      return phase;
    },
    get turn() {
      return turn;
    },
    get seat() {
      return mySeat;
    },
    get myPlays() {
      return myPlays;
    },
  };

  const params = new URLSearchParams(location.search);
  const preset = (params.get("room") || "").trim().toUpperCase();
  if (preset.length === 4) codeInput.value = preset;
})();
