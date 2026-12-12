/* 歌曲一览：从 assets/data/music.json 渲染曲目卡片 */
(function () {
  "use strict";

  const grid = document.getElementById("songs-grid");
  if (!grid) return;

  const searchEl = document.getElementById("songs-search");
  const sortEl = document.getElementById("songs-sort");
  const statusEl = document.getElementById("songs-status");
  const emptyEl = document.getElementById("songs-empty");
  const countEls = document.querySelectorAll("[data-song-count]");
  const chips = Array.from(document.querySelectorAll(".songs-chip"));
  const diffEl = document.getElementById("songs-diff");
  const DIFF_KEY = "hh-songs-diff";

  const DIFF_LABEL = {
    easy: "EASY",
    normal: "NORMAL",
    hard: "HARD",
    expert: "EXPERT",
    master: "MASTER",
  };

  let songs = [];
  let level = "all";
  let keyword = "";
  let playDiff = localStorage.getItem(DIFF_KEY) || "expert";

  const chartFor = (song, diff) => (song.chartUrls && song.chartUrls[diff]) || "#";

  // 每首曲子单独记难度；没选过就用工具栏的默认值
  const picked = new Map();
  const chosenDiff = (song) => picked.get(song.id) || playDiff;

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  const masterLevel = (song) => {
    const m = song.difficulties.find((d) => d.difficulty === "master");
    return m ? m.playLevel : 0;
  };

  const inLevel = (lv) => {
    if (level === "all") return true;
    const master = lv;
    if (level === "easy") return master <= 20;
    if (level === "mid") return master >= 21 && master <= 25;
    if (level === "high") return master >= 26 && master <= 28;
    if (level === "top") return master >= 29;
    return true;
  };

  function render() {
    const kw = keyword.trim().toLowerCase();
    let list = songs.filter((s) => {
      if (!inLevel(masterLevel(s))) return false;
      if (!kw) return true;
      return (
        s.title.toLowerCase().includes(kw) ||
        (s.composer || "").toLowerCase().includes(kw) ||
        (s.lyricist || "").toLowerCase().includes(kw) ||
        (s.pronunciation || "").includes(keyword.trim())
      );
    });

    if (sortEl.value === "level") list = list.slice().sort((a, b) => masterLevel(b) - masterLevel(a));
    else if (sortEl.value === "title") list = list.slice().sort((a, b) => a.title.localeCompare(b.title, "ja"));
    else list = list.slice().sort((a, b) => b.id - a.id); // 新曲 id 更大

    grid.innerHTML = list
      .map(
        (s) => `
      <article class="song-card" data-id="${s.id}">
        <button type="button" class="song-card__jacket" aria-label="进入 ${esc(s.title)} 的 KTV 歌词">
          <img src="${esc(s.jacket)}" alt="" width="320" height="320" loading="lazy" decoding="async">
          <span class="song-card__play" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="currentColor"><path class="icon-play" d="M8 5v14l11-7z"/><path class="icon-pause" d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>
          </span>
        </button>
        <div class="song-card__body">
          <h2 class="song-card__title">${esc(s.title)}</h2>
          <p class="song-card__meta">${esc(s.composer || "—")}</p>
          <ul class="song-card__diffs">
            ${s.difficulties
              .map(
                (d) => `<li>
                  <button type="button" class="song-diff song-diff--${esc(d.difficulty)}${
                  d.difficulty === chosenDiff(s) ? " is-chosen" : ""
                }" data-diff="${esc(d.difficulty)}"
                     title="选中 ${DIFF_LABEL[d.difficulty] || esc(d.difficulty)} 难度">
                    <span>${DIFF_LABEL[d.difficulty] || esc(d.difficulty)}</span><b>${d.playLevel}</b>
                  </button>
                </li>`
              )
              .join("")}
          </ul>
        </div>
        <a class="song-card__link" href="${esc(chartFor(s, chosenDiff(s)))}" target="_blank" rel="noopener">
          试玩 ${DIFF_LABEL[chosenDiff(s)]}<svg class="icon" aria-hidden="true"><use href="#i-external"></use></svg>
        </a>
      </article>`
      )
      .join("");

    if (statusEl) {
      statusEl.textContent = kw || level !== "all" ? `筛选出 ${list.length} 首` : "";
    }
    if (emptyEl) emptyEl.hidden = list.length > 0;
  }

  function bind() {
    if (searchEl) {
      searchEl.addEventListener("input", () => {
        keyword = searchEl.value;
        render();
      });
    }
    if (sortEl) sortEl.addEventListener("change", render);
    if (diffEl) {
      diffEl.value = playDiff;
      diffEl.addEventListener("change", () => {
        playDiff = diffEl.value;
        localStorage.setItem(DIFF_KEY, playDiff);
        picked.clear();
        render();
      });
    }
    // 点曲绘：进入这首歌的 KTV 歌词页
    grid.addEventListener("click", (e) => {
      const jacket = e.target.closest(".song-card__jacket");
      if (!jacket) return;
      e.preventDefault();

      const card = jacket.closest(".song-card");
      if (!card) return;
      location.href = `ktv.html?id=${encodeURIComponent(card.dataset.id)}`;
    });

    grid.addEventListener("click", (e) => {
      const chip = e.target.closest(".song-diff");
      if (!chip) return;
      const card = chip.closest(".song-card");
      if (!card) return;
      const id = Number(card.dataset.id);
      const diff = chip.dataset.diff;
      const song = songs.find((s) => s.id === id);
      if (!song) return;

      picked.set(id, diff);
      for (const c2 of card.querySelectorAll(".song-diff")) {
        c2.classList.toggle("is-chosen", c2.dataset.diff === diff);
      }
      const link = card.querySelector(".song-card__link");
      if (link) {
        link.href = chartFor(song, diff);
        link.innerHTML = `试玩 ${DIFF_LABEL[diff]}<svg class="icon" aria-hidden="true"><use href="#i-external"></use></svg>`;
      }

    });

    for (const chip of chips) {
      chip.addEventListener("click", () => {
        level = chip.getAttribute("data-level") || "all";
        for (const c of chips) c.classList.toggle("is-active", c === chip);
        render();
      });
    }
  }

  async function init() {
    try {
      const res = await fetch("assets/data/music.json");
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      songs = data.songs || [];
      for (const el of countEls) el.textContent = String(songs.length);
      bind();
      render();
    } catch (err) {
      grid.innerHTML = "";
      if (statusEl) statusEl.textContent = "曲目数据加载失败，刷新试试。";
    }
  }

  init();
})();
