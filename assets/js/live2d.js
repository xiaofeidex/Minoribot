/* 花里实乃里 Live2D 舞台
 * ------------------------------------------------------------
 * 用法：
 *   const stage = await MinoriStage.mount(el, { view: "bust" });
 *   stage.react("head");        // 摸头
 *   stage.setTalking(true);     // 说话时嘴动
 *   stage.setMood("shy");       // 情绪：normal / happy / shy
 *   stage.destroy();
 *
 * 模型没有动作文件，姿态在 beforeModelUpdate 里逐帧驱动：
 * 目标值 → 缓动平滑 → 写入参数，所以不会出现硬切。
 */
(function () {
  "use strict";

  const SELF = document.currentScript
    ? new URL(document.currentScript.src)
    : new URL("assets/js/live2d.js", location.href);
  const ASSETS = new URL("../", SELF);

  const VENDOR = [
    new URL("vendor/live2dcubismcore.min.js", ASSETS).href,
    new URL("vendor/pixi.min.js", ASSETS).href,
    new URL("vendor/pixi-live2d-display-cubism4.min.js", ASSETS).href,
  ];

  const MODEL_URL = new URL("live2d/minori/minori.model3.json", ASSETS).href;

  // 站姿基准（扫参得出：负值让手臂自然垂下）
  const BASE = {
    ParamArmL1: -52,
    ParamArmR1: -52,
    ParamArmL2: -4,
    ParamArmR2: -4,
    ParamArmL3: -8,
    ParamArmR3: -8,
    ParamShoulderL: -2,
    ParamShoulderR: -2,
  };

  let loadingPromise = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("加载失败：" + src));
      document.head.appendChild(s);
    });
  }

  function loadVendor() {
    if (loadingPromise) return loadingPromise;
    loadingPromise = (async () => {
      for (const src of VENDOR) {
        if (src.includes("pixi.min") && window.PIXI) continue;
        if (src.includes("cubismcore") && window.Live2DCubismCore) continue;
        if (src.includes("live2d-display") && window.PIXI && window.PIXI.live2d) continue;
        await loadScript(src);
      }
      if (!window.PIXI || !window.PIXI.live2d) throw new Error("Live2D 运行时未就绪");
      return true;
    })();
    return loadingPromise;
  }

  const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
  const clamp01 = (x) => Math.min(1, Math.max(0, x));

  async function mount(container, options) {
    const opts = Object.assign(
      {
        view: "bust",
        interactive: true,
        settings: null, // 可选：内联的 model3 配置（预览用）
        onLoad: null,
      },
      options || {}
    );

    await loadVendor();

    const app = new PIXI.Application({
      backgroundAlpha: 0,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      resizeTo: container,
    });
    container.appendChild(app.view);
    app.view.style.display = "block";
    app.view.style.width = "100%";
    app.view.style.height = "100%";

    let model;
    try {
      let source = MODEL_URL;
      if (opts.settings) {
        source = URL.createObjectURL(
          new Blob([JSON.stringify(opts.settings)], { type: "application/json" })
        );
      }
      model = await PIXI.live2d.Live2DModel.from(source, { autoInteract: false });
    } catch (err) {
      app.destroy(true, { children: true });
      throw err;
    }

    app.stage.addChild(model);
    const core = model.internalModel.coreModel;
    const rawSet = (id, v) => core.setParameterValueById(id, v);

    // 未缩放的原始尺寸：缩放后 model.width 会变
    const mw = model.internalModel.width;
    const mh = model.internalModel.height;

    const state = {
      mood: "normal",
      moodMix: 0,
      talking: false,
      talkPhase: 0,
      reaction: null,
      blinkAt: 0,
      blinkStart: -1,
      offsetY: 0,
      smooth: Object.create(null),
      fidgetAt: 0,
      fidget: 0,
    };

    function layout() {
      const w = app.screen.width;
      const h = app.screen.height;
      if (opts.view === "bust") {
        const scale = (h * 2.25) / mh;
        model.scale.set(scale);
        model.x = w / 2 - (mw * scale) / 2;
        model.y = -h * 0.30 + state.offsetY;
      } else {
        const scale = Math.min(w / mw, h / mh) * 0.98;
        model.scale.set(scale);
        model.x = w / 2 - (mw * scale) / 2;
        model.y = h - mh * scale + state.offsetY;
      }
    }
    layout();
    app.renderer.on("resize", layout);



    /* ---------- 动作播放（使用官方 motion3.json） ---------- */
    const motionGroups = (model.internalModel && model.internalModel.motionManager &&
      model.internalModel.motionManager.settings &&
      model.internalModel.motionManager.settings.motions) || {};

    // 待机动作交给官方 pose 循环
    if (motionGroups.Idle && motionGroups.Idle.length) {
      model.internalModel.motionManager.groups.idle = "Idle";
      model.motion("Idle");
    }

    const PRIORITY = (window.PIXI && PIXI.live2d && PIXI.live2d.MotionPriority) || {};

    function playGroup(name, priority) {
      const list = motionGroups[name];
      if (!list || !list.length) return false;
      // 有多个动作就随机挑一个，避免每次反应一样
      const index = Math.floor(Math.random() * list.length);
      try {
        model.motion(name, index, priority);
        return true;
      } catch (e) {
        return false;
      }
    }

    // 建一份「文件名 → 分组 + 下标」的索引，供互动按钮按名字播放
    const motionIndex = [];
    for (const [group, list] of Object.entries(motionGroups)) {
      list.forEach((m, i) => {
        const file = String(m.File || "");
        motionIndex.push({
          group,
          index: i,
          name: file.split("/").pop().replace(".motion3.json", ""),
        });
      });
    }

    /** 按名字片段找动作并播放，例如 playMotion("tilthead") */
    function playMotion(pattern, priority) {
      const hit = motionIndex.find((m) => m.name.includes(pattern));
      if (!hit) return false;
      try {
        model.motion(hit.group, hit.index, priority || PRIORITY.FORCE);
        return true;
      } catch (e) {
        return false;
      }
    }

    /** 播表情（facial 动作），叠在当前动作之上 */
    function playFace(pattern, priority) {
      const hit = motionIndex.find((m) => m.group === "Face" && m.name.includes(pattern));
      if (!hit) return false;
      try {
        model.motion(hit.group, hit.index, priority || PRIORITY.FORCE);
        return true;
      } catch (e) {
        return false;
      }
    }

    const REACTION_GROUP = { head: "TapHead", body: "TapBody", hand: "TapBody", hand2: "TapBody" };

    function startReaction(type) {
      const group = REACTION_GROUP[type] || "TapBody";
      playGroup(group, PRIORITY.FORCE);
    }

    // 动作期间不做任何手写参数覆盖，交还给动作曲线
    model.internalModel.on("beforeModelUpdate", () => {
      model.y = (opts.view === "bust" ? -app.screen.height * 0.30 : app.screen.height - mh * model.scale.y) + state.offsetY;
    });
    /* ---------- 交互 ---------- */
    const onPointer = (e) => {
      if (!opts.interactive) return;
      const rect = app.view.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const y = (e.clientY - rect.top) / rect.height;
      if (y < 0.42) startReaction("head");
      else if (x < 0.32 || x > 0.68) startReaction("hand");
      else startReaction("body");
    };
    if (opts.interactive) app.view.addEventListener("pointerdown", onPointer);

    const controller = {
      model,
      app,
      react: startReaction,
      setTalking() {
        /* 动作文件已包含口型，这里保留接口不做处理 */
      },
      setMood(m) {
        if (m === "happy") playGroup("TapBody", PRIORITY.NORMAL);
        else if (m === "shy") playGroup("TapBody", PRIORITY.NORMAL);
        else if (m === "normal") playGroup("Idle", PRIORITY.IDLE);
      },
      playGroup,
      playMotion,
      playFace,
      listMotions: () => motionIndex.map((m) => ({ name: m.name, group: m.group })),
      resize: layout,
      destroy() {
        if (opts.interactive) app.view.removeEventListener("pointerdown", onPointer);
        app.destroy(true, { children: true });
      },
    };

    // 方便调试与自动化测试
    container.__minoriStage = controller;
    if (typeof opts.onLoad === "function") opts.onLoad(controller);
    return controller;
  }

  window.MinoriStage = { mount };
})();
