/* 花花Bot 文档站交互脚本 */
(function () {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- theme ---------- */
  const THEME_KEY = "hh-theme";

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    $$(".theme-toggle").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(theme === "dark"));
      btn.setAttribute("aria-label", theme === "dark" ? "切换到浅色主题" : "切换到深色主题");
    });
  }

  $$(".theme-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      applyTheme(next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (e) {
        /* ignore */
      }
    });
  });

  applyTheme(document.documentElement.dataset.theme || "light");

  /* ---------- header shadow ---------- */
  const header = $(".site-header");
  if (header) {
    const onScroll = () => header.classList.toggle("is-stuck", window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  /* ---------- mobile nav ---------- */
  const navToggle = $(".nav-toggle");
  const nav = $("#site-nav");
  if (navToggle && nav) {
    const closeNav = () => {
      nav.classList.remove("is-open");
      navToggle.setAttribute("aria-expanded", "false");
    };
    navToggle.addEventListener("click", () => {
      const open = nav.classList.toggle("is-open");
      navToggle.setAttribute("aria-expanded", String(open));
    });
    $$("a", nav).forEach((a) => a.addEventListener("click", closeNav));
    document.addEventListener("click", (e) => {
      if (!nav.classList.contains("is-open")) return;
      if (nav.contains(e.target) || navToggle.contains(e.target)) return;
      closeNav();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeNav();
    });
  }

  /* ---------- reveal on scroll ---------- */
  const revealItems = $$(".reveal");
  if (revealItems.length) {
    if (reduceMotion || !("IntersectionObserver" in window)) {
      revealItems.forEach((el) => el.classList.add("is-in"));
    } else {
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          });
        },
        { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
      );
      revealItems.forEach((el) => io.observe(el));
    }
  }

  /* ---------- toast ---------- */
  let toastEl = $(".toast");
  let toastTimer = 0;

  function toast(message) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "toast";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = message;
    requestAnimationFrame(() => toastEl.classList.add("is-visible"));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("is-visible"), 1900);
  }

  /* ---------- copy commands ---------- */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.cssText = "position:fixed;top:-1000px;opacity:0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy") ? resolve() : reject(new Error("copy failed"));
      } catch (err) {
        reject(err);
      } finally {
        document.body.removeChild(area);
      }
    });
  }

  $$("[data-copy]").forEach((el) => {
    el.addEventListener("click", () => {
      const text = el.getAttribute("data-copy");
      copyText(text).then(
        () => toast("已复制 " + text),
        () => toast("复制失败，请手动选择")
      );
    });
  });

  /* ---------- command search ---------- */
  const searchInput = $("#cmdSearch");
  if (searchInput) {
    const rows = $$(".cmd-row");
    const counter = $("#searchCount");
    const empty = $("#searchEmpty");
    const groups = $$("[data-search-group]");

    const filter = () => {
      const q = searchInput.value.trim().toLowerCase();
      let shown = 0;
      rows.forEach((row) => {
        const haystack = (
          row.getAttribute("data-keywords") +
          " " +
          row.textContent
        ).toLowerCase();
        const hit = !q || haystack.includes(q);
        row.hidden = !hit;
        if (hit) shown += 1;
      });
      groups.forEach((group) => {
        const any = $$(".cmd-row", group).some((row) => !row.hidden);
        group.hidden = q !== "" && !any;
      });
      if (empty) empty.classList.toggle("is-visible", shown === 0);
      if (counter) {
        counter.textContent = q ? `${shown} 条结果` : "";
        counter.hidden = !q;
      }
    };

    searchInput.addEventListener("input", filter);
    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement !== searchInput) {
        e.preventDefault();
        searchInput.focus();
        searchInput.select();
      }
    });
    filter();
  }

  /* ---------- scrollspy ---------- */
  const spyLinks = $$(".side-links a[href^='#']");
  if (spyLinks.length && "IntersectionObserver" in window) {
    const map = new Map();
    spyLinks.forEach((link) => {
      const id = link.getAttribute("href").slice(1);
      const section = document.getElementById(id);
      if (section) map.set(section, link);
    });
    const spy = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          spyLinks.forEach((l) => l.classList.remove("is-active"));
          const link = map.get(entry.target);
          if (link) link.classList.add("is-active");
        });
      },
      { rootMargin: "-20% 0px -65% 0px", threshold: 0 }
    );
    map.forEach((link, section) => spy.observe(section));
    if (!spyLinks.some((l) => l.classList.contains("is-active"))) {
      spyLinks[0].classList.add("is-active");
    }
  }

  /* ---------- music player ---------- */
  const player = $("#player");
  const audio = $("#player-audio");
  if (player && audio) {
    const playBtn = $("#player-toggle");
    const fill = $("#player-fill");
    const bar = $("#player-bar");
    const timeEl = $("#player-time");
    const track = $(".track");
    const trackBtn = $("#track-toggle");
    let seeking = false;

    const fmt = (s) => {
      if (!Number.isFinite(s)) return "0:00";
      const m = Math.floor(s / 60);
      const sec = Math.floor(s % 60);
      return m + ":" + String(sec).padStart(2, "0");
    };

    const sync = () => {
      const duration = audio.duration || 0;
      const pct = duration ? (audio.currentTime / duration) * 100 : 0;
      if (!seeking && fill) fill.style.width = pct + "%";
      if (timeEl) timeEl.textContent = fmt(audio.currentTime) + " / " + fmt(duration);
      if (bar) bar.setAttribute("aria-valuenow", String(Math.round(pct)));
    };

    const setPlaying = (playing) => {
      player.classList.toggle("is-playing", playing);
      if (track) track.classList.toggle("is-paused", !playing);
      if (playBtn) {
        playBtn.setAttribute("aria-label", playing ? "暂停" : "播放");
        playBtn.setAttribute("aria-pressed", String(playing));
      }
      if (trackBtn) trackBtn.textContent = playing ? "暂停播放" : "播放这首歌";
    };

    const toggle = () => {
      if (audio.paused) {
        audio.play().catch(() => toast("浏览器阻止了播放，请再点一次"));
      } else {
        audio.pause();
      }
    };

    if (playBtn) playBtn.addEventListener("click", toggle);
    if (trackBtn) trackBtn.addEventListener("click", toggle);

    /* ---- 播放列表 ---- */
    let items = $$(".playlist__item", player);
    const coverEl = $("#player-cover");
    const titleEl = $("#player-title");
    const artistEl = $("#player-artist");
    const prevBtn = $("#player-prev");
    const nextBtn = $("#player-next");
    const listBtn = $("#player-list");
    const listEl = $("#playlist");
    let current = 0;

    const setCurrent = (index, autoplay) => {
      if (!items.length) return;
      current = ((index % items.length) + items.length) % items.length;
      const btn = items[current];
      const img = $("img", btn);
      audio.src = btn.getAttribute("data-src");
      if (coverEl && img) {
        coverEl.src = img.src;
        coverEl.alt = $("b", btn).textContent + " 歌曲封面";
      }
      if (titleEl) titleEl.textContent = $("b", btn).textContent;
      if (artistEl) artistEl.textContent = $(".playlist__text span", btn).textContent;
      items.forEach((it, i) => it.classList.toggle("is-current", i === current));
      if (fill) fill.style.width = "0%";
      sync();
      if (autoplay) {
        audio.play().catch(() => setPlaying(false));
      }
    };

    const step = (dir, autoplay = true) => setCurrent(current + dir, autoplay);

    if (prevBtn) prevBtn.addEventListener("click", () => step(-1));
    if (nextBtn) nextBtn.addEventListener("click", () => step(1));

    function bindItem(btn) {
      if (btn.dataset.bound) return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", () => {
        const i = items.indexOf(btn);
        if (i === -1) return;
        if (i === current) toggle();
        else setCurrent(i, true);
      });
    }

    items.forEach(bindItem);

    /* ---- 从歌曲数据追加「MMJ 全曲」 ---- */
    let dynamicList = null;

    function addTrack(t) {
      if (!listEl) return -1;
      const existing = items.findIndex((it) => it.getAttribute("data-src") === t.src);
      if (existing >= 0) return existing;

      if (!dynamicList) {
        const head = document.createElement("p");
        head.className = "playlist__head";
        head.textContent = "MORE MORE JUMP! 全曲";
        dynamicList = document.createElement("ol");
        dynamicList.className = "playlist__list";
        listEl.appendChild(head);
        listEl.appendChild(dynamicList);
      }

      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "playlist__item";
      btn.setAttribute("data-src", t.src);
      btn.innerHTML = `<img src="${t.cover || ""}" alt="" width="34" height="34" loading="lazy">
        <span class="playlist__text"><b>${t.title}</b><span>${t.artist || "MORE MORE JUMP!"}</span></span>
        <span class="playlist__eq" aria-hidden="true"><i></i><i></i><i></i></span>`;
      li.appendChild(btn);
      dynamicList.appendChild(li);
      bindItem(btn);
      items.push(btn);
      return items.length - 1;
    }

    async function loadSongData() {
      if (!listEl) return;
      try {
        const res = await fetch("assets/data/music.json");
        if (!res.ok) return;
        const data = await res.json();
        for (const s of data.songs || []) {
          if (!s.audio) continue;
          addTrack({ src: s.audio, title: s.title, artist: s.composer || "MORE MORE JUMP!", cover: s.jacket });
        }
        const head = listEl.querySelector(".playlist__head");
        if (head && dynamicList) {
          const count = dynamicList.querySelectorAll(".playlist__item").length;
          const all = listEl.querySelectorAll(".playlist__head");
          if (all[1]) all[1].textContent = `MORE MORE JUMP! 全曲 · ${count} 首`;
        }
      } catch (e) {
        /* 数据缺失时静默降级 */
      }
    }

    loadSongData();

    /* 供「歌曲一览」等页面调用 */
    window.HHPlayer = {
      play(track) {
        const idx = addTrack(track);
        if (idx < 0) return false;
        setCurrent(idx, true);
        return true;
      },
      pause() {
        audio.pause();
      },
      toggle() {
        toggle();
      },
      isPlaying() {
        return !audio.paused;
      },
      currentSrc() {
        return audio.getAttribute("src") || "";
      },
    };

    if (listBtn && listEl) {
      listBtn.addEventListener("click", () => {
        const open = listEl.hasAttribute("hidden");
        listEl.toggleAttribute("hidden", !open);
        listBtn.setAttribute("aria-expanded", String(open));
        // 列表打开时让展开的播放器不被裁切
        player.classList.toggle("has-list", open);
      });
      document.addEventListener("click", (e) => {
        if (!player.contains(e.target)) {
          listEl.setAttribute("hidden", "");
          listBtn.setAttribute("aria-expanded", "false");
          player.classList.remove("has-list");
        }
      });
    }

    // 键盘：← → 切歌
    player.addEventListener("keydown", (e) => {
      if (e.target.matches("input,textarea")) return;
      if (e.key === "ArrowRight" && e.altKey) step(1);
      if (e.key === "ArrowLeft" && e.altKey) step(-1);
    });

    audio.addEventListener("play", () => setPlaying(true));
    audio.addEventListener("pause", () => setPlaying(false));
    audio.addEventListener("timeupdate", sync);
    audio.addEventListener("loadedmetadata", sync);
    audio.addEventListener("ended", () => {
      if (items.length > 1) {
        step(1);
      } else {
        audio.currentTime = 0;
        audio.play().catch(() => setPlaying(false));
      }
    });

    if (bar) {
      const seek = (clientX) => {
        const rect = bar.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        if (audio.duration) audio.currentTime = ratio * audio.duration;
        sync();
      };
      bar.addEventListener("pointerdown", (e) => {
        seeking = true;
        bar.setPointerCapture(e.pointerId);
        seek(e.clientX);
      });
      bar.addEventListener("pointermove", (e) => {
        if (seeking) seek(e.clientX);
      });
      bar.addEventListener("pointerup", (e) => {
        seeking = false;
        seek(e.clientX);
      });
      bar.addEventListener("keydown", (e) => {
        if (e.key === "ArrowRight") audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 5);
        if (e.key === "ArrowLeft") audio.currentTime = Math.max(0, audio.currentTime - 5);
      });
    }

    // 触摸设备没有 hover，点一下唱片展开控制条
    player.addEventListener("click", (e) => {
      if (window.matchMedia("(hover: hover)").matches) return;
      if (player.classList.contains("is-open")) return;
      e.preventDefault();
      player.classList.add("is-open");
    });
  }

  /* ---------- year ---------- */
  $$("[data-year]").forEach((el) => {
    el.textContent = String(new Date().getFullYear());
  });
})();
