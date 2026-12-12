/* 花花Bot 聊天窗口：与 AstrBot 的花里实乃里人格对话
 * - 浏览器只请求同源的 /api/chat（或 build.mjs 里配置的地址）
 * - AstrBot 的 API Key 保存在服务端代理里，绝不下发到前端
 */
(function () {
  "use strict";

  const root = document.getElementById("chat");
  if (!root) return;

  const $ = (sel, scope = root) => scope.querySelector(sel);
  const launcher = $("#chat-launcher");
  const panel = $("#chat-panel");
  const log = $("#chat-log");
  const form = $("#chat-form");
  const input = $("#chat-input");
  const sendBtn = $("#chat-send");
  const closeBtn = $("#chat-close");
  const clearBtn = $("#chat-clear");
  const suggest = $("#chat-suggest");

  const ENDPOINT = (root.getAttribute("data-endpoint") || "").trim();
  const PREFIX = root.getAttribute("data-prefix") || "";
  const STORE_KEY = "hh-chat-v1";
  const SESSION_KEY = "hh-chat-session";
  const MAX_LEN = 500;

  const welcome = "ふふっ、你来啦！今天也要一起加油哦～有什么想聊的吗？";
  const demoMode = !ENDPOINT || /[?&]chat-demo\b/.test(location.search);

  let history = [];
  let busy = false;

  /* ---------- 会话标识 ---------- */
  function sessionId() {
    let id = null;
    try {
      id = localStorage.getItem(SESSION_KEY);
    } catch (e) {
      /* 隐私模式 */
    }
    if (!id) {
      id =
        "web-" +
        (crypto.randomUUID
          ? crypto.randomUUID()
          : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
      try {
        localStorage.setItem(SESSION_KEY, id);
      } catch (e) {
        /* ignore */
      }
    }
    return id;
  }

  /* ---------- 消息渲染 ---------- */
  function timeLabel() {
    const d = new Date();
    return (
      String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0")
    );
  }

  function scrollToEnd(smooth) {
    const run = () => log.scrollTo({ top: log.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    requestAnimationFrame(run);
  }

  function addMessage(role, text, opts = {}) {
    const wrap = document.createElement("div");
    wrap.className = `chat__msg chat__msg--${role}`;

    if (role === "bot") {
      const avatar = document.createElement("img");
      avatar.className = "chat__msg-avatar";
      avatar.src = "assets/img/minori-avatar-round.png";
      avatar.alt = "";
      avatar.width = 28;
      avatar.height = 28;
      wrap.appendChild(avatar);
    }

    const body = document.createElement("div");
    body.className = "chat__bubble";

    if (opts.typing) {
      body.classList.add("chat__bubble--typing");
      body.innerHTML = "<i></i><i></i><i></i>";
    } else {
      body.textContent = text;
    }
    wrap.appendChild(body);

    if (!opts.typing) {
      const time = document.createElement("span");
      time.className = "chat__time";
      time.textContent = timeLabel();
      wrap.appendChild(time);
    }

    log.appendChild(wrap);
    scrollToEnd(true);
    return { wrap, body };
  }

  function addNotice(text, kind) {
    const p = document.createElement("p");
    p.className = "chat__notice" + (kind ? " chat__notice--" + kind : "");
    p.textContent = text;
    log.appendChild(p);
    scrollToEnd(true);
    return p;
  }


  /* ---------- 历史记录 ---------- */
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(history.slice(-40)));
    } catch (e) {
      /* ignore */
    }
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function renderHistory() {
    log.textContent = "";
    if (!history.length) {
      addMessage("bot", welcome);
      suggest.hidden = false;
      return;
    }
    suggest.hidden = true;
    history.forEach((m) => {
      addMessage(m.role === "bot" ? "bot" : "user", m.text);
    });
  }

  /* ---------- 请求 ---------- */
  async function ask(text) {
    const payload = {
      username: sessionId(),
      session_id: sessionId(),
      message: PREFIX + text,
    };

    let res;
    try {
      res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch (netErr) {
      // fetch 抛错 = 请求在网络上就没走通（代理没起 / 反向代理没生效 / 跨域被拦）
      const e = new Error("__NETWORK__");
      e.network = true;
      throw e;
    }

    const raw = await res.text();
    let data = null;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch (e) {
      data = null;
    }

    if (!res.ok) {
      let detail = "";
      if (data && (data.error || data.message)) {
        detail = String(data.error || data.message);
      } else {
        // IIS 的默认错误页是 HTML，只取标题，别把整段标记糊到界面上
        const title = /<title>([^<]*)<\/title>/i.exec(raw || "");
        detail =
          (title && title[1].trim()) ||
          String(raw || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
      }
      const err = new Error("HTTP " + res.status + (detail ? " · " + detail.slice(0, 120) : ""));
      err.status = res.status;
      throw err;
    }
    if (!data) throw new Error("返回内容不是合法 JSON");
    const reply = data.reply || data.text || data.message || "";
    if (!reply) throw new Error("服务没有返回回复内容");
    return String(reply);
  }

  function hintForStatus(status) {
    if (status === 404) return "IIS 没有把 /api/chat 转给代理：检查 web.config 的规则是否生效、路径是否写错。";
    if (status === 502 || status === 503 || status === 504)
      return "IIS 转发过去了，但代理没有响应：确认 chat_proxy.py 正在运行，且端口和 web.config 里的一致。";
    if (status === 500) return "IIS 配置有问题：多半是没装 URL Rewrite / ARR，或 ARR 没开启代理。";
    if (status === 403) return "被拒绝了：检查 API Key 的 chat 权限。";
    if (status === 429) return "发送太快了，稍等一会儿再试。";
    return "如果持续失败，请检查代理是否启动、API Key 是否有效。";
  }

  function demoReply(text) {
    const canned = [
      "嘿嘿，被你这么一说我有些害羞了～不过谢谢你愿意和我聊天！",
      "嗯嗯！我觉得只要不放弃，总有一天会站上更大的舞台的！",
      "今天也要元气满满地度过哦！有什么烦恼都可以跟我说说～",
      "这首歌我也很喜欢！下次一起听听看吧♪",
    ];
    if (/运势|运气/.test(text)) return "今天的运势是——大吉！适合听歌和冲刺活动哦，加油！";
    if (/歌|推荐/.test(text)) return "那我推荐《天使のクローバー》！是我们的代表曲，听完整个人都会开心起来♪";
    return canned[Math.floor(Math.random() * canned.length)];
  }

  async function send(text) {
    const value = text.trim().slice(0, MAX_LEN);
    if (!value || busy) return;

    busy = true;
    sendBtn.disabled = true;
    input.value = "";
    resize();
    suggest.hidden = true;

    history.push({ role: "user", text: value });
    addMessage("user", value);
    save();

    const typing = addMessage("bot", "", { typing: true });

    try {
      const reply = demoMode
        ? await new Promise((r) => setTimeout(() => r(demoReply(value)), 700))
        : await ask(value);

      typing.wrap.remove();
      addMessage("bot", reply);
      history.push({ role: "bot", text: reply });
      save();
    } catch (err) {
      typing.wrap.remove();
      if (err.network) {
        addNotice("消息没能发出去：连不上聊天服务。", "error");
        addNotice(
          "通常是这三种情况：① 反向代理 /api/chat 没生效；② 代理进程没在运行；③ 页面不是从网站地址打开（而是双击了本地文件）。",
          "hint"
        );
      } else {
        addNotice("没能连上实乃里：" + err.message, "error");
        addNotice(hintForStatus(err.status), "hint");
      }
    } finally {
      busy = false;
      sendBtn.disabled = false;
      input.focus();
    }
  }

  /* ---------- 面板开合 ---------- */
  function open() {
    if (!panel.hidden) return;
    panel.hidden = false;
    launcher.setAttribute("aria-expanded", "true");
    root.classList.add("is-open");
    scrollToEnd(false);
    setTimeout(() => input.focus({ preventScroll: true }), 120);
  }

  function close() {
    if (panel.hidden) return;
    panel.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    root.classList.remove("is-open");
    launcher.focus({ preventScroll: true });
  }

  launcher.addEventListener("click", () => (panel.hidden ? open() : close()));
  closeBtn.addEventListener("click", close);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) close();
  });

  clearBtn.addEventListener("click", () => {
    history = [];
    save();
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (e) {
      /* ignore */
    }
    renderHistory();
    addNotice("对话已清空，重新开始吧。", "hint");
    input.focus();
  });

  /* ---------- 输入框 ---------- */
  function resize() {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 120) + "px";
  }

  input.addEventListener("input", resize);

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const value = input.value;
    if (!value.trim()) return;
    send(value);
  });

  suggest.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-say]");
    if (!btn) return;
    send(btn.getAttribute("data-say"));
  });

  /* ---------- 初始化 ---------- */
  history = load();
  renderHistory();
  if (demoMode) {
    const badge = document.createElement("span");
    badge.className = "chat__demo";
    badge.textContent = "演示";
    $("#chat-panel .chat__head").appendChild(badge);
  }
})();
