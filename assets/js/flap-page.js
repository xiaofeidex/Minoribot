/* 实乃里会飞：侧栏（音效/音乐开关、成绩上传、排行榜） */
(function () {
  "use strict";

  const boardEl = document.getElementById("flap-board");
  if (!boardEl) return;

  const API_PORT = 8084;
  const apiBase = `${location.protocol}//${location.hostname}:${API_PORT}`;
  const NAME_KEY = "hh-flap-name";
  const BEST_KEY = "hh-flap-best";

  const musicBtn = document.getElementById("flap-music");
  const uploadBtn = document.getElementById("flap-upload");
  const refreshBtn = document.getElementById("flap-refresh");
  const modal = document.getElementById("flap-modal");
  const modalTitle = document.getElementById("flap-modal-title");
  const modalText = document.getElementById("flap-modal-text");
  const nameInput = document.getElementById("flap-name");
  const modalError = document.getElementById("flap-modal-error");
  const okBtn = document.getElementById("flap-modal-ok");
  const cancelBtn = document.getElementById("flap-modal-cancel");
  const tipEl = document.getElementById("flap-boardtip");

  const MEDAL = ["🥇", "🥈", "🥉"];

  /* ---------- 音乐开关（联动站点播放器） ---------- */
  function syncMusic() {
    if (!musicBtn) return;
    const playing = window.HHPlayer ? window.HHPlayer.isPlaying() : false;
    musicBtn.textContent = playing ? "音乐：开" : "音乐：关";
    musicBtn.setAttribute("aria-pressed", String(playing));
  }

  if (musicBtn) {
    musicBtn.addEventListener("click", () => {
      const H = window.HHPlayer;
      if (!H) {
        musicBtn.textContent = "音乐：不可用";
        return;
      }
      if (H.isPlaying()) H.pause();
      else H.toggle();
      setTimeout(syncMusic, 120);
    });
    document.addEventListener("hh:player", syncMusic);
    setTimeout(syncMusic, 600);
  }

  /* ---------- 排行榜 ---------- */
  function renderBoard(list) {
    boardEl.innerHTML = "";
    if (!list || !list.length) {
      if (tipEl) tipEl.hidden = false;
      return;
    }
    if (tipEl) tipEl.hidden = true;
    list.forEach((row, i) => {
      const li = document.createElement("li");
      li.className = "flap__boardrow";
      if (i < 3) li.classList.add("is-top");
      li.innerHTML = `
        <span class="flap__rank">${MEDAL[i] || i + 1}</span>
        <span class="flap__who">${escapeHtml(row.name)}</span>
        <span class="flap__score">${row.score}</span>`;
      boardEl.appendChild(li);
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }

  async function loadBoard() {
    try {
      const res = await fetch(`${apiBase}/api/scores?game=flap&limit=10`);
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      renderBoard(data.scores || []);
    } catch (err) {
      if (tipEl) {
        tipEl.hidden = false;
        tipEl.textContent = "排行榜暂时连不上（服务端没开？）";
      }
    }
  }

  if (refreshBtn) refreshBtn.addEventListener("click", loadBoard);

  /* ---------- 上传成绩 ---------- */
  let pendingScore = 0;

  function openModal() {
    const best = Number(localStorage.getItem(BEST_KEY) || 0);
    if (best <= 0) {
      alert("还没有成绩，先飞一轮再来上传吧～");
      return;
    }
    pendingScore = best;
    const saved = localStorage.getItem(NAME_KEY) || "";
    modalError.textContent = "";
    if (saved) {
      modalTitle.textContent = `用「${saved}」上传？`;
      modalText.textContent = `本次成绩 ${best} 分。想换个名字直接改下面的输入框。`;
      nameInput.value = saved;
    } else {
      modalTitle.textContent = "起个名字吧";
      modalText.textContent = `第一次上传，填个名字记在排行榜上（最多 12 个字）。本次成绩 ${best} 分。`;
      nameInput.value = "";
    }
    modal.hidden = false;
    setTimeout(() => nameInput.focus(), 60);
  }

  function closeModal() {
    modal.hidden = true;
  }

  async function submit() {
    const name = (nameInput.value || "").trim();
    if (!name) {
      modalError.textContent = "名字不能为空";
      nameInput.focus();
      return;
    }
    okBtn.disabled = true;
    modalError.textContent = "";
    try {
      const res = await fetch(`${apiBase}/api/scores`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ game: "flap", name, score: pendingScore }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "上传失败");
      localStorage.setItem(NAME_KEY, name);
      renderBoard(data.scores || []);
      closeModal();
      if (tipEl) {
        tipEl.hidden = false;
        if (data.improved === false) {
          tipEl.textContent = `这已经不是你最好的成绩了（榜上 ${data.best} 分）`;
        } else {
          tipEl.textContent = data.rank ? `上传成功，第 ${data.rank} 名！` : "上传成功！";
        }
        const text = tipEl.textContent;
        setTimeout(() => {
          if (tipEl.textContent === text) tipEl.hidden = true;
        }, 3200);
      }
    } catch (err) {
      const msg = err.message === "Failed to fetch" ? "连不上成绩服务" : err.message;
      modalError.textContent = msg.includes("占用") ? `${msg}（换个名字再试）` : msg;
      if (msg.includes("占用")) {
        nameInput.focus();
        nameInput.select();
      }
    } finally {
      okBtn.disabled = false;
    }
  }

  if (uploadBtn) uploadBtn.addEventListener("click", openModal);
  if (okBtn) okBtn.addEventListener("click", submit);
  if (cancelBtn) cancelBtn.addEventListener("click", closeModal);
  if (nameInput) {
    nameInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") submit();
      if (e.key === "Escape") closeModal();
    });
  }
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });
  }

  loadBoard();
})();
