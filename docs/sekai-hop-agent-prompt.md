# 任务：为 MinoriBot 网站开发「世界跳跳 · SEKAI Hop」小游戏

> 把下面整段内容作为任务发给执行 Agent 即可。仓库：https://github.com/xiaofeidex/Minoribot （镜像：https://git.backcits.com/qizuiQIZ/MinoriBot ）。

---

你是一名资深前端 / 小游戏工程师。请在现有 **MinoriBot** 静态网站里新增一个原创、可直接玩的「蓄力跳跃」小游戏页面，参考 Bilibili Toy《SEKAI Hop · 世界跳跳》的**玩法与节奏**，但用自己的代码、美术和本站主题实现。

## 参考页面

- 入口：<https://www.bilibili.com/toy/sekai-jump/index.html>
- 游戏本体（iframe）：<https://www.bilibilitoy.com/toy/sekai-jump/index.html>

**只参考玩法，不复制代码、素材、模型、音乐、字体、文案、UI 布局。** 角色固定为本站主题角色「花里实乃里」，不做原站的 31 位角色 / 6 组合选择器。

## 1. 项目背景

- 仓库：<https://github.com/xiaofeidex/Minoribot>（镜像 <https://git.backcits.com/qizuiQIZ/MinoriBot>），线上站点 `http://minoribot-qiz.art/`。
- 纯静态站：HTML + CSS + 原生 JS，**无框架、无构建步骤**。请直接改仓库产物文件。
- 视觉风格：工业制图风（暖纸底 + 墨黑 + 珊瑚橙）。设计系统在 `assets/css/theme.css`、`assets/css/theme-motion.css`，字体 Anybody / Martian Mono / FieldSC 在 `assets/fonts/`（SIL OFL）。**复用现有 CSS 变量和组件，不要另起一套配色。**
- 现有小游戏：`gomoku.html`（五子棋）、`flap.html`（实乃里会飞）、`doudizhu.html`（斗地主）；小游戏入口 `games.html`。新页面的接入方式请对齐 `flap.html`。

## 2. 现有壳子与约定（先读文件再动手）

- 每个页面是自包含的完整 HTML：最快做法是从 `flap.html` **复制** 头部、`site-header`、footer、音乐播放器、聊天窗、脚本标签，再替换主内容。
- 引用顺序（参照 `flap.html`，`?v=` 版本号以仓库当前为准，改过的资源递增）：
  - `assets/css/main.css`
  - `assets/css/theme.css` + `assets/css/nav-dial.css` + `assets/css/theme-motion.css`
  - 新增 `assets/css/hop.css?v=1`
  - `<body class="page-hop">`，页面自己的 class 全部使用 `.hop` / `.hop-*` 前缀，避免全局样式泄漏。
  - 脚本：`assets/js/main.js`、`assets/js/chat.js`、新增 `assets/js/hop.js?v=1`、`assets/js/theme.js`、`assets/js/motion.js`；保持现有顺序，游戏脚本放 `theme.js` 前。
- `theme.js` 在运行时会：
  1. 注入紧凑顶栏和**圆盘栏目导航**（`T` 打开、`Esc` 关闭）；
  2. 拦截同源 `.html` 链接做幕布转场。游戏的按钮 / 操作**不要**用普通 `<a href="xxx.html">` 来触发逻辑（返回摸摸豪斯的链接可以）。
  3. 键盘只监听 `T`、`Esc` 和圆盘打开时的方向键 / Enter；你的游戏键盘处理（Space / ↑）需只在本页生效，并阻止页面滚动。
- 现有主题变量大致有：`--bg / --paper / --surface / --surface-2 / --ink / --ink-2 / --muted / --accent (#ff7a5c) / --accent-deep / --line / --line-strong / --font-zh / --font-display (Anybody) / --font-mono (Martian) / --radius: 2px`。具体读 `assets/css/theme.css`。按钮直接复用 `.btn .btn--primary .btn--ghost .btn--sm`；卡片视觉参考 `.flap__panel`（直角、1px 边、硬阴影、等宽小标签）。
- 可用素材（只能用已有的或由它们合成）：`assets/img/minori-stand.png`（516×958 全身立绘、透明底）、`minori-chibi.png`（113×173 小人）、`minori-avatar.png`、`minori-avatar-round.png`、`minori-mini.webp`、`cover-clover.png`。**不要爬取/新增官方 3D 模型、Live2D、音乐、图片。**
- 页面需要保持站点现有 header / footer / 播放器 / 聊天入口 / 主题切换 / 圆盘导航正常工作。

## 3. 参考玩法（公开页面文案要点，玩法层面的目标）

- 标题「SEKAI Hop · 世界跳跳」；**按住蓄力 · 松手跳出去**。
- 按住画面蓄力，松手起跳，蓄力越久跳得越远；台子被压扁表示蓄力程度。
- 踩中台面继续跳；踩空就掉下去。
- 踩在**中心圆 = 彩虹 PERFECT**（满额连击分）、**中圈 = 粉色 GREAT**（按 70% 结算），两者都叠 **COMBO**。
- 踩在**台边 = 蓝色 GOOD**（+1 分，但**中断 COMBO**）。
- 跳得越远，台子越小、间距越散；后期有些台子会沿跳线前后移动（踩稳后停止）。
- 桌面端也可用空格或 ↑ 蓄力；有声音 / BGM 开关；最高分存本机；有结算页（本局得分、新纪录、历史最高、跳过的台子数、PERFECT/GREAT/GOOD 次数、最长 COMBO、再跳一次 / 换个搭档）。
- 原站还有成绩卡、周排行榜、拖动观察角色视角、沉浸模式、关于页——部分作为加分项，P0 不要求。

## 4. 必须实现（P0，验收项）

### 4.1 页面与接入

- 新建 `hop.html`，标题「世界跳跳 · 花花Bot」，`<body class="page-hop">`；包含 `page-hero`：面包屑 `首页 > 摸摸豪斯 > 世界跳跳`、`<h1>世界跳跳</h1>`、简短描述、`meta-chip`（如「按住蓄力」「三档判定」「本地最高分」）。复用站点 header / footer / player / chat 壳（从 `flap.html` 拷贝）。
- 主区域：桌面双栏——左侧游戏舞台，右侧栏「怎么玩 / 最高分 / 音效·音乐开关 / 返回摸摸豪斯」；移动端上下堆叠。整体参考 `.flap` 的栅格，但舞台更大、更高（建议桌面 canvas 宽约 760–860px、高 ≥ 480px；手机 100% 宽、保证 390×844 竖屏可玩、无横向滚动）。
- 游戏用 **Canvas 2D** 实现（不要 Three.js / 构建工具 / npm 依赖）。用 `devicePixelRatio`（上限 2）+ `ResizeObserver` 处理缩放，画面保持锐利。
- 新增 `assets/js/hop.js`（游戏逻辑 + 页面交互 + 音效）与 `assets/css/hop.css`（只作用于 `.page-hop` / `.hop-*`）。
- `games.html`：在 `.game-grid` 中新增「世界跳跳」卡片（结构照现有 `.game-card`，`--accent:#ff7a5c`）：
  - 封面 `assets/img/hop-cover.webp`（约 760×428；可用现有 `minori-chibi.png` / `minori-stand.png` 在纸底 + 珊瑚色块上合成，禁止用外部版权图）；
  - badge「本站自制」，标题「世界跳跳」，一句卖点（如「按住蓄力、松手起跳，踩中中心有 PERFECT 连击」），tags（`蓄力跳跃` / `连击判定` / `本地最高分`），按钮「开始跳跃」→ `hop.html`；
  - 把页面 badges 的「5 款游戏」改为「6 款游戏」；grep 其他出现「5 款」「五款」「05 款」的地方同步更新。
- **不要**改 `theme.js` 的圆盘栏目数组（固定 6 栏）；新页面不进圆盘，通过摸摸豪斯入口即可。

### 4.2 核心玩法

- **开始界面**（Canvas 内或 DOM 覆盖层均可）：标题、操作提示「按住蓄力 · 松手起跳」、最高分、声音 / BGM 开关、开始按钮；点击舞台或按钮开始。
- **操作**：按住蓄力、松手起跳；支持鼠标、触控（Pointer Events）、键盘 `Space` / `ArrowUp`；按住期间阻止页面滚动和文本选择；`pointercancel`、失焦时安全释放，避免卡在蓄力状态。
- **蓄力**：力量 0→1，约 0.9–1.4s 封顶，继续按住不超过最大值；台子和角色随蓄力被压扁/下压（视觉反馈）；有蓄力条或刻度。松手后按蓄力值决定沿跳跃轴的抛物线距离与高度。
- **世界与相机**：等距 / 斜视的菱形台面（顶面 + 侧面厚度）沿固定斜向轴排布；当前台 + 下一台；相机平滑跟随（lerp）并随难度轻微缩放；角色站在当前台面中心，跳跃按抛物线运动。
- **判定**（在台面上清楚地画出判定圈）：落点相对下一台中心的偏差 →
  - 中心圆：**PERFECT**（满额连击分，combo +1，专属特效 / 音效）
  - 中圈：**GREAT**（该次得分 × 0.7 结算，combo +1）
  - 台边：**GOOD**（+1 分，combo 归零）
  - 台外 / 踩空：掉落，本局结束
  - 结果显示对应文字（PERFECT / GREAT / GOOD）与特效。
- **计分**：PERFECT / GREAT 累积 combo；combo 越高单次得分越多（实现一个简单清晰的公式即可，例如 PERFECT = 2 + combo 加成、GREAT = 该次 PERFECT 分 × 0.7 取整、GOOD = 1）；GOOD 断连。结算与侧栏显示本局得分与最高分；`localStorage` 保存本地最高分（key `hh-hop-best`），刷新后仍在；破纪录显示「新纪录！」。
- **难度曲线**：成功跳台越多，下一台尺寸逐渐变小（有下限）、间距逐渐变大（有上限）、加入随机波动；必须保证每个间距在最大蓄力可覆盖范围内（不能出死局），且最小蓄力能到达近距；前几跳要容易。
- **失败与重开**：失败先播短暂掉落 / 淡出，再显示**居中结算面板**（遮罩 + 卡片）：本局得分、历史最高（或新纪录）、跳过的台子数、PERFECT/GREAT/GOOD 次数、最长 COMBO，按钮「再跳一次」「返回摸摸豪斯」。重开要完全重置物理 / 相机 / 连击 / 统计，但保留最高分与开关设置。
- **暂停**：`document.hidden` / `blur` 时暂停动画与蓄力并保留状态；恢复后继续或展示暂停遮罩；不要在后台空转 rAF。
- **视觉**：必须有本站设计感——纸色 / 点阵背景、珊瑚橙半调圆、墨黑线条、直角 / 刻度 / 编号（如 `STAGE 01`）等制图元素；角色用 `minori-stand.png`（或 `minori-chibi.png`）在 Canvas 上绘制，要有落地压扁、起跳拉伸 / 倾斜、阴影；HUD 的分数 / COMBO / 判定用 Martian / Anybody 字体（等 `document.fonts.ready` 再首帧绘制，或提供 fallback）。
- **主题**：跟随 `document.documentElement.dataset.theme`（站点的主题按钮会切换 `light/dark`），监听变化重绘或至少两套主题下都清晰可读；不要做坏深色模式。
- **声音**：WebAudio 合成音效（无音频文件）：蓄力 tick（音高随蓄力上升、注意节流）、起跳、落地、PERFECT 音、失败音；提供「音效：开/关」「音乐：开/关」两个按钮（可仿 `flap-page.js` 的 `#flap-mute` / `#flap-music` 逻辑）；音乐按钮联动 `window.HHPlayer`（用 `isPlaying()/pause()/toggle()`，不可用时降级为禁用 / 隐藏）；设置写入 `localStorage`（如 `hh-hop-sound`、`hh-hop-music`）；AudioContext 必须在用户手势后 resume；页面隐藏 / 失焦时不要留长音。
- **可访问性**：canvas 有等价文字描述（`role="img"` / `aria-label`）和可见的操作说明；按钮可 Tab 聚焦、有 `aria-label` / `aria-pressed`；键盘操作时 `preventDefault` 阻止页面滚动；`prefers-reduced-motion: reduce` 时关闭屏幕震动、粒子等花哨动效但玩法不变；颜色对比可读。

### 4.3 质量与自测

- 纯 vanilla JS（ES2018+ 即可），无外部网络依赖；不引入 CDN / npm / 框架 / 大体积图片音频；新文件尽量 < 150 KB（不含封面图）。
- 清理调试代码（可保留 `window.__hopDebug` 只读状态方便测试）；不要残留 console.log。
- 用 `python -m http.server 8000` 起本地静态服务，用 Chrome / Edge 无头（Playwright / CDP 均可）自测，至少验证：
  1. 桌面 1440×950、手机 390×844 首屏布局正常、无横向滚动；`hop.html` 无 console error、无新资源 404；
  2. 鼠标按住 / 松开、触控按住 / 松开、键盘 Space 与 ↑ 都能蓄力起跳；`pointercancel`、窗口失焦不会卡住；
  3. 中心落点显示 PERFECT 且 combo +1；中圈 GREAT；台边 GOOD 且 combo 重置；踩空进入结算；重开后分数归零但最高分保留；
  4. 刷新页面后最高分仍在；音效 / 音乐开关状态保持；切到深色主题画面仍可用；
  5. 页面隐藏 / 恢复后游戏不跳帧、不卡死；
  6. `games.html` 新卡片可进入 `hop.html`，计数已更新；圆盘导航、主题切换、播放器、聊天入口不受影响；其余旧页面无回归错误；
  7. 用无头浏览器截图（至少桌面 + 手机）检查判定圈清晰、HUD 可读、文字不重叠。测试截图等临时文件不要提交。
- 更新 `changelog.html`：在时间线最上面加新版本条目（日期 + 版本 tag，注明「世界跳跳」小游戏）；`README.md` 如有页面 / 游戏清单也补一行。
- 最后 `git status` 检查没有临时文件、截图、调试日志；`server/config.json`、`server/scores.json`、任何 token 不进仓库。按仓库提交风格提交（如 `feat(hop): 新增世界跳跳小游戏`）并推送当前分支；**不要 force push**。

## 5. 加分项（P1，选做，不影响 P0 验收）

- 结果成绩卡 / 下载 PNG（Canvas 合成：分数、最高分、角色、判定统计）；不外发数据。
- 本地统计：最高连击、总跳数等额外存档。
- 排行榜（可选）：复用 `server/score_api.py`（端口 8084，当前 `GAMES` 只有 `flap / doudizhu / gomoku`；如需上传成绩，要在服务端加 `hop` 并验证同 IP / 同名规则与测试，**P0 不做，不要因此拖慢主体**）。
- 角色演出：空闲呼吸、蓄力抖动、跳跃旋转、落地压缩、失败时的实乃里语气气泡（如「嘿！」「再来一次！」）。
- 更丰富背景：纸纹、视差、慢速轨道环、粒子和轻微屏幕震动（遵守 reduced-motion）。

## 6. 禁止事项

- 不要复制 / 搬运 Bilibili 游戏的源码、图片、模型、音乐、字体、文案，不要复刻它的 UI 布局或 3D 角色模型；只参考玩法与节奏。
- 不要新增官方版权素材；只复用 `assets/` 已有资源（或由它们合成新封面）。
- 不要破坏现有页面和脚本（`theme.js` 注入的导航 / 转场 / 主题切换、`motion.js`、播放器、聊天）。除必要接线外不要改其他游戏页；不要改 `server/`、`ops/`（除非做 P1 排行榜）。
- 不加分析 / 外链 / 自动上传；不做需要联网才能玩的功能——游戏本体必须离线可玩。

## 7. 交付回复格式

1. 改了哪些文件；
2. 玩法 / 视觉实现要点（100 字内）；
3. 自测结果（逐条对应 4.3 清单，标明通过 / 未测）；
4. 本地运行与游玩方式（1–2 行）；
5. 未做 / 限制（如未做排行榜、角色选择等）。

## 8. 仓库锚点（先实际读取再动手）

- `flap.html` —— 最好的页面模板（header / footer / player / chat、CSS / JS 引用、`flap__*` 视觉与侧栏结构）
- `assets/css/theme.css`、`assets/css/nav-dial.css`、`assets/css/theme-motion.css`
- `assets/js/theme.js`、`assets/js/motion.js`、`assets/js/flap.js`、`assets/js/flap-page.js`
- `games.html`（`.game-grid` 卡片标记与计数文案）、`assets/img/`、`assets/fonts/`
- `changelog.html` 顶部最新版本格式

---

**开始前如有冲突（例如仓库里已经有 `hop.html` 或游戏逻辑），先检查并沿用 / 复用；有无法确定的产品取舍按本说明的 P0 优先，最后在交付回复里说明。**
