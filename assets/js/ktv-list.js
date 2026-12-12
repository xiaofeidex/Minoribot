/* ============================================================
   花花Bot · 歌曲一览（songs.html，原 ktv-list.html）
   数据源：assets/data/ktv-index.json
   - 支持 700+ 曲目毫秒级搜索、分团筛选（存在 unit 字段时自动启用）、
     演唱版本筛选、多维排序、随机点歌与分批渐进渲染
   ============================================================ */
(function () {
  "use strict";

  var grid = document.getElementById("ktv-list-grid");
  if (!grid) return;

  var UNITS = [
    { key: "all",              label: "全部",                   color: "#f4785f" },
    { key: "idol",             label: "MORE MORE JUMP!",        color: "#88dd44" },
    { key: "light_music_club", label: "Leo/need",               color: "#4455dd" },
    { key: "street",           label: "Vivid BAD SQUAD",        color: "#ee1166" },
    { key: "theme_park",       label: "Wonderlands×Showtime",   color: "#ff9900" },
    { key: "school_refusal",   label: "25時、ナイトコードで。", color: "#884499" },
    { key: "vocaloid",         label: "VIRTUAL SINGER",         color: "#33ccbb" },
    { key: "other",            label: "其他",                   color: "#8d85a0" }
  ];

  var UNIT_MAP = {};
  UNITS.forEach(function (u) { UNIT_MAP[u.key] = u; });

  var BATCH_SIZE = 48;

  /* ---------- 难度 / 谱面（chartview 预览） ---------- */
  var DIFF_ORDER = ["easy", "normal", "hard", "expert", "master"];
  var DIFF_LABEL = { easy: "EASY", normal: "NORMAL", hard: "HARD", expert: "EXPERT", master: "MASTER" };
  var DIFF_KEY = "hh-chart-diff";
  var picked = {};                 /* songId -> 选中的难度 */
  var defaultDiff = "expert";
  try {
    var saved = localStorage.getItem(DIFF_KEY);
    if (DIFF_ORDER.indexOf(saved) >= 0) defaultDiff = saved;
  } catch (e) {}

  function diffOf(song) {
    return picked[song.id] || defaultDiff;
  }

  /* chartview.unipjsk.com/preview 需要：谱面 sus、bgm、曲绘、等级 */
  function chartURL(song, diff) {
    var list = song.difficulties || [];
    var found = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].difficulty === diff) { found = list[i]; break; }
    }
    if (!found || !song.jacket) return "";
    var pad = ("000" + song.id).slice(-4) + "_01";
    var sus = "https://assets-esa.unipjsk.com/startapp/music/music_score/" + pad + "/" + diff;
    /* 谱面音源优先用虚拟歌手版，纯音乐用 instrumental */
    var bgmAb = song.chartBgm || ("vs_" + pad);
    var bgm = "https://assets-esa.unipjsk.com/ondemand/music/long/" + bgmAb + "/" + bgmAb + ".mp3";
    var idx = DIFF_ORDER.indexOf(diff);
    return "https://chartview.unipjsk.com/preview?" +
      "musicId=" + song.id +
      "&sus=" + encodeURIComponent(sus) +
      "&bgm=" + encodeURIComponent(bgm) +
      "&cover=" + encodeURIComponent(song.jacket) +
      "&offset=9000" +
      "&title=" + encodeURIComponent(song.title || "") +
      "&lyricist=" + encodeURIComponent(song.lyricist || "") +
      "&composer=" + encodeURIComponent(song.composer || "") +
      "&arranger=" + encodeURIComponent(song.arranger || "") +
      "&playLevel=" + found.level +
      "&difficulty=" + idx +
      "&mode=preview";
  }

  function diffChipsHTML(song) {
    var list = song.difficulties || [];
    if (!list.length) return "";
    var chosen = diffOf(song);
    var html = "";
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      if (DIFF_ORDER.indexOf(d.difficulty) < 0) continue;
      html += '<span class="ktv-diff ktv-diff--' + d.difficulty +
        (d.difficulty === chosen ? " is-chosen" : "") +
        '" data-diff="' + d.difficulty + '" title="' + DIFF_LABEL[d.difficulty] + ' Lv' + d.level + '">' +
        DIFF_LABEL[d.difficulty].slice(0, 4) + '<b>' + d.level + "</b></span>";
    }
    return '<div class="ktv-card__diffs">' + html + "</div>";
  }


  var el = {
    search: document.getElementById("ktv-list-search"),
    clear: document.getElementById("ktv-list-clear"),
    sort: document.getElementById("ktv-list-sort"),
    vocal: document.getElementById("ktv-list-vocal"),
    vocalWrap: document.getElementById("ktv-list-vocal-wrap"),
    unitChips: document.getElementById("ktv-unit-chips"),
    status: document.getElementById("ktv-list-status"),
    empty: document.getElementById("ktv-list-empty"),
    moreWrap: document.getElementById("ktv-list-more"),
    moreBtn: document.getElementById("ktv-list-more-btn"),
    randomBtn: document.getElementById("ktv-random-btn"),
    resetBtn: document.getElementById("ktv-reset-btn"),
    counts: document.querySelectorAll("[data-ktv-total]")
  };

  var state = {
    songs: [],
    filtered: [],
    rendered: 0,
    keyword: "",
    unit: "all",
    vocal: "all",
    sort: "id"
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function vocalBadge(song) {
    if (song.vocalType === "original_song") {
      return '<span class="ktv-card__ver ktv-card__ver--vs">VS</span>';
    }
    if (song.vocalType === "another_vocal") {
      return '<span class="ktv-card__ver">Another</span>';
    }
    return '<span class="ktv-card__ver">SEKAI</span>';
  }

  function cardHTML(song) {
    var u = song.unit && UNIT_MAP[song.unit] ? UNIT_MAP[song.unit] : null;
    var playable = !song.noLyrics && !song.pendingLyrics && (song.lines || 0) > 0;
    var chosen = diffOf(song);
    var leftFoot = u
      ? '<span class="ktv-card__unit" style="--unit-c:' + u.color + '"><i></i>' + esc(u.label) + "</span>"
      : '<span class="ktv-card__unit" style="--unit-c:#f4785f"><i></i>逐句分色</span>';

    var cover = '<div class="ktv-card__cover">' +
        '<div class="ktv-card__cover-placeholder" aria-hidden="true"><svg class="icon"><use href="#i-music"></use></svg></div>' +
        (song.jacket
          ? '<img src="' + esc(song.jacket) + '" alt="' + esc(song.title) + ' 曲绘" width="320" height="320" loading="lazy" decoding="async" onerror="this.remove()">'
          : "") +
        '<div class="ktv-card__top-tags">' +
          '<span class="ktv-card__id">#' + esc(song.id) + "</span>" +
          (song.noLyrics
            ? '<span class="ktv-card__ver ktv-card__ver--nolrc">纯音乐</span>'
            : (song.pendingLyrics
                ? '<span class="ktv-card__ver ktv-card__ver--nolrc">待补歌词</span>'
                : vocalBadge(song))) +
        "</div>" +
        (playable
          ? '<div class="ktv-card__hover" aria-hidden="true"><span class="ktv-card__cta"><svg class="icon"><use href="#i-play"></use></svg>唱这首</span></div>'
          : "") +
      "</div>";

    var body = '<div class="ktv-card__body">' +
        '<h2 class="ktv-card__title">' + esc(song.title || "未知曲目") + "</h2>" +
        '<p class="ktv-card__composer">' + esc(song.composer || "—") + "</p>" +
        diffChipsHTML(song) +
        '<div class="ktv-card__foot">' +
          leftFoot +
          (song.noLyrics
            ? '<span class="ktv-card__lines">无歌词</span>'
            : (song.pendingLyrics
                ? '<span class="ktv-card__lines">歌词待补</span>'
                : '<span class="ktv-card__lines">' + esc(song.lines || 0) + " 句</span>")) +
        "</div>" +
        '<span class="ktv-card__chart" data-diff="' + chosen + '" role="button" tabindex="0">' +
          "谱面 " + DIFF_LABEL[chosen] + '<svg class="icon" aria-hidden="true"><use href="#i-external"></use></svg>' +
        "</span>" +
      "</div>";

    if (!playable) {
      return '<div class="ktv-card ktv-card--nolrc" data-id="' + song.id + '">' + cover + body + "</div>";
    }
    return '<a class="ktv-card" data-id="' + song.id + '" href="ktv.html?id=' + encodeURIComponent(song.id) + '">' +
      cover + body + "</a>";
  }

  function appendBatch() {
    var list = state.filtered;
    var nextEnd = Math.min(list.length, state.rendered + BATCH_SIZE);
    if (nextEnd <= state.rendered) return;

    var html = "";
    for (var i = state.rendered; i < nextEnd; i++) {
      html += cardHTML(list[i]);
    }
    grid.insertAdjacentHTML("beforeend", html);
    state.rendered = nextEnd;

    if (el.moreWrap) {
      var remaining = list.length - state.rendered;
      el.moreWrap.hidden = remaining <= 0;
      if (el.moreBtn && remaining > 0) {
        el.moreBtn.textContent = "加载更多（剩余 " + remaining + " 首）";
      }
    }
  }

  function applyFilter() {
    var kw = state.keyword.trim().toLowerCase();
    var list = state.songs.filter(function (s) {
      var tags = s.tags && s.tags.length ? s.tags : (s.unit ? [s.unit] : []);
      if (state.unit !== "all" && tags.indexOf(state.unit) < 0) return false;
      if (state.vocal !== "all" && (s.vocalType || "sekai") !== state.vocal) return false;
      if (!kw) return true;
      return (
        String(s.id).indexOf(kw) >= 0 ||
        (s.title || "").toLowerCase().indexOf(kw) >= 0 ||
        (s.composer || "").toLowerCase().indexOf(kw) >= 0 ||
        (s.pronunciation || "").indexOf(state.keyword.trim()) >= 0
      );
    });

    if (state.sort === "new") {
      list.sort(function (a, b) { return Number(b.id) - Number(a.id); });
    } else if (state.sort === "title") {
      list.sort(function (a, b) { return (a.title || "").localeCompare(b.title || "", "ja"); });
    } else if (state.sort === "lines") {
      list.sort(function (a, b) { return (b.lines || 0) - (a.lines || 0); });
    } else {
      /* 默认：按编号倒序（新的在前） */
      list.sort(function (a, b) { return Number(b.id) - Number(a.id); });
    }

    state.filtered = list;
    state.rendered = 0;
    grid.innerHTML = "";
    appendBatch();

    if (el.empty) el.empty.hidden = list.length > 0;
    if (el.status) {
      var isFiltered = kw || state.unit !== "all" || state.vocal !== "all";
      el.status.textContent = isFiltered
        ? "匹配 " + list.length + " / " + state.songs.length + " 首"
        : "共收录 " + state.songs.length + " 首曲目";
    }
    if (el.clear) el.clear.hidden = !state.keyword;
  }

  function buildDynamicFilters(songs) {
    /* 若 ktv-index.json 含 unit 字段（由全曲库脚本补充），自动启用 6 团筛选栏 */
    var presentUnits = {};
    var presentVocals = {};
    songs.forEach(function (s) {
      /* 一首歌可能同时属于多个团（各团翻唱版本），计数按标签归属累加 */
      var tags = s.tags && s.tags.length ? s.tags : (s.unit ? [s.unit] : []);
      tags.forEach(function (t) { presentUnits[t] = (presentUnits[t] || 0) + 1; });
      if (s.vocalType) presentVocals[s.vocalType] = (presentVocals[s.vocalType] || 0) + 1;
    });

    var unitKeys = Object.keys(presentUnits);
    if (el.unitChips && unitKeys.length >= 2) {
      el.unitChips.innerHTML = "";
      UNITS.forEach(function (u) {
        if (u.key !== "all" && !presentUnits[u.key]) return;
        var count = u.key === "all" ? songs.length : presentUnits[u.key];
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ktv-chip" + (u.key === "all" ? " is-active" : "");
        btn.setAttribute("data-unit", u.key);
        btn.style.setProperty("--chip-c", u.color);
        btn.innerHTML = "<i></i><span>" + esc(u.label) + " (" + count + ")</span>";
        btn.addEventListener("click", function () {
          state.unit = u.key;
          Array.prototype.forEach.call(el.unitChips.querySelectorAll(".ktv-chip"), function (c) {
            c.classList.toggle("is-active", c.getAttribute("data-unit") === u.key);
          });
          applyFilter();
        });
        el.unitChips.appendChild(btn);
      });
      el.unitChips.hidden = false;
    }

    if (el.vocalWrap && Object.keys(presentVocals).length >= 2) {
      el.vocalWrap.hidden = false;
    }
  }

  function renderSkeletons() {
    var html = "";
    for (var i = 0; i < 8; i++) {
      html += '<div class="ktv-skeleton" aria-hidden="true"></div>';
    }
    grid.innerHTML = html;
  }

  function bindEvents() {
    /* 卡片内：切难度（不跳转）+ 打开谱面 */
    grid.addEventListener("click", function (e) {
      var chip = e.target.closest ? e.target.closest(".ktv-diff") : null;
      if (chip) {
        e.preventDefault();
        e.stopPropagation();
        var card = chip.closest(".ktv-card");
        var id = card ? Number(card.getAttribute("data-id")) : NaN;
        var diff = chip.getAttribute("data-diff");
        if (!id || !diff) return;
        picked[id] = diff;
        Array.prototype.forEach.call(card.querySelectorAll(".ktv-diff"), function (c) {
          c.classList.toggle("is-chosen", c === chip);
        });
        var link = card.querySelector(".ktv-card__chart");
        if (link) {
          link.setAttribute("data-diff", diff);
          link.innerHTML = "谱面 " + (DIFF_LABEL[diff] || diff) +
            '<svg class="icon" aria-hidden="true"><use href="#i-external"></use></svg>';
        }
        return;
      }
      var chart = e.target.closest ? e.target.closest(".ktv-card__chart") : null;
      if (chart) {
        e.preventDefault();
        e.stopPropagation();
        var card2 = chart.closest(".ktv-card");
        var id2 = card2 ? Number(card2.getAttribute("data-id")) : NaN;
        var song = null;
        for (var i = 0; i < state.songs.length; i++) {
          if (Number(state.songs[i].id) === id2) { song = state.songs[i]; break; }
        }
        if (!song) return;
        var url = chartURL(song, chart.getAttribute("data-diff") || diffOf(song));
        if (url) window.open(url, "_blank", "noopener");
        return;
      }
    });

    if (el.search) {
      el.search.addEventListener("input", function () {
        state.keyword = el.search.value;
        applyFilter();
      });
    }
    if (el.clear) {
      el.clear.addEventListener("click", function () {
        state.keyword = "";
        if (el.search) { el.search.value = ""; el.search.focus(); }
        applyFilter();
      });
    }
    if (el.sort) {
      el.sort.addEventListener("change", function () {
        state.sort = el.sort.value;
        applyFilter();
      });
    }
    if (el.vocal) {
      el.vocal.addEventListener("change", function () {
        state.vocal = el.vocal.value;
        applyFilter();
      });
    }
    if (el.moreBtn) {
      el.moreBtn.addEventListener("click", appendBatch);
    }
    if (el.randomBtn) {
      el.randomBtn.addEventListener("click", function () {
        var pool = state.filtered.length ? state.filtered : state.songs;
        if (!pool.length) return;
        var pick = pool[Math.floor(Math.random() * pool.length)];
        location.href = "ktv.html?id=" + encodeURIComponent(pick.id);
      });
    }
    if (el.resetBtn) {
      el.resetBtn.addEventListener("click", function () {
        state.keyword = "";
        state.unit = "all";
        state.vocal = "all";
        if (el.search) el.search.value = "";
        if (el.vocal) el.vocal.value = "all";
        if (el.unitChips) {
          Array.prototype.forEach.call(el.unitChips.querySelectorAll(".ktv-chip"), function (c) {
            c.classList.toggle("is-active", c.getAttribute("data-unit") === "all");
          });
        }
        applyFilter();
      });
    }

    /* 键盘快捷键：按 / 聚焦搜索框 */
    document.addEventListener("keydown", function (e) {
      if (e.key === "/" && el.search && document.activeElement !== el.search && !/input|textarea|select/i.test(document.activeElement.tagName)) {
        e.preventDefault();
        el.search.focus();
        el.search.select();
      }
    });

    /* 滚动接近底部时自动加载下一批，720 首丝滑无卡顿 */
    if ("IntersectionObserver" in window && el.moreWrap) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting && !el.moreWrap.hidden) {
            appendBatch();
          }
        });
      }, { rootMargin: "320px 0px" });
      io.observe(el.moreWrap);
    }
  }

  function boot() {
    renderSkeletons();
    bindEvents();

    fetch("assets/data/ktv-index.json", { cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error("ktv-index.json -> " + r.status);
        return r.json();
      })
      .then(function (data) {
        state.songs = (data && data.songs) || [];
        Array.prototype.forEach.call(el.counts, function (n) {
          n.textContent = String(state.songs.length);
        });
        buildDynamicFilters(state.songs);
        applyFilter();
      })
      .catch(function (err) {
        grid.innerHTML = "";
        if (el.status) el.status.textContent = "曲库索引加载失败：" + err.message;
        if (el.empty) el.empty.hidden = false;
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
