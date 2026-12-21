# 任务：为 MinoriBot 网站复刻「SEKAI Hop · 世界跳跳」小游戏（个人自用）

> 把整段发给执行 Agent。仓库：https://github.com/xiaofeidex/Minoribot（镜像：https://git.backcits.com/qizuiQIZ/MinoriBot ）。

---

你是资深前端 / 小游戏工程师。请在现有 **MinoriBot** 静态网站里新增一个「世界跳跳 · SEKAI Hop」小游戏页面。**这是用户个人自用的仿制版本：允许直接使用原 Bilibili Toy 的素材、模型、音乐、字体、文案，甚至原站代码；尽量贴近原站体验。** 要求实现原站的 **31 位角色 / 6 个组合选择器**，但**默认角色改为花里实乃里（mmj-minori），默认组合为 MORE MORE JUMP!（mmj）**。

## 参考来源（原站）

- 入口：<https://www.bilibili.com/toy/sekai-jump/index.html>
- 游戏本体：<https://www.bilibilitoy.com/toy/sekai-jump/index.html>（B 站外层只是壳，真正游戏在上面的 iframe）
- 主脚本：`./assets/index-BE8tToee.js`（约 625 KB，已打包 Three.js + 自定义模型加载 + 游戏逻辑，gzip 压缩；抓取请用 Node `fetch` 或带 `Accept-Encoding: gzip` 的客户端并解压）
- 原站会读取角色/模型/音频的路径，见下文「我已确认的原站资产与数据」。

**允许与鼓励**：复用原站代码、3D 模型（`model.bin`）、角色贴图、音效、BGM、角色语音、字体、UI 文案、数字与配色；把它们下载到本站仓库内本地运行（不要长期热链原域名，避免跨域和失效）。
**边界**：仅个人自用，不要再去公开传播原站素材，也不要改坏 MinoriBot 现有页面；素材来源与「个人自用仿制」性质在 README / 注释中注明。

## 1. 项目背景与接入

- 仓库：<https://github.com/xiaofeidex/Minoribot>；纯静态站 HTML + CSS + 原生 JS，无构建步骤。线上 `http://minoribot-qiz.art/`。
- 站点视觉：工业制图风（暖纸底 + 墨黑 + 珊瑚橙），设计系统在 `assets/css/theme.css`、`assets/css/theme-motion.css`，字体 Anybody / Martian Mono / FieldSC 在 `assets/fonts/`（SIL OFL）。**站点外壳**（header / footer / player / chat / 圆盘导航）必须保持 MinoriBot 现有风格；**游戏本体**可保留原站 UI 与视觉。
- 已有小游戏：`gomoku.html`、`flap.html`、`doudizhu.html`；入口 `games.html`。新页面接入方式请对齐 `flap.html`。
- 每个页面是自包含完整 HTML。最快做法：从 `flap.html` 复制头部、`site-header`、footer、音乐播放器、聊天窗、脚本标签，再替换主内容。
- 引用顺序（参照 `flap.html`，`?v=` 以仓库当前为准，改动过的资源递增版本号）：
  - CSS：`assets/css/main.css`、`theme.css`、`nav-dial.css`、`theme-motion.css`；新增 `assets/css/hop.css?v=1`
  - `<body class="page-hop">`；页面自己的 class 用 `.hop` / `.hop-*` 前缀；原站游戏内部样式请放在独立文件或 iframe 中，避免污染全局。
  - JS：`assets/js/main.js`、`assets/js/chat.js`、新增 `assets/js/hop.js?v=1`（或 iframe 方案不需要）、`assets/js/theme.js`、`assets/js/motion.js`；保持现有顺序。
- `theme.js` 运行时行为（注意）：
  1. 注入紧凑顶栏和**圆盘栏目导航**（`T` 打开、`Esc` 关闭）；
  2. 拦截同源 `.html` 链接做幕布转场——游戏按钮不要用普通 `<a href="xxx.html">` 触发逻辑（返回链接可以）；
  3. 只监听 `T`、`Esc` 和圆盘打开时的方向键 / Enter。
- 可用主题变量：`--bg / --paper / --surface / --surface-2 / --ink / --ink-2 / --muted / --accent (#ff7a5c) / --accent-deep / --line / --line-strong / --font-zh / --font-display / --font-mono / --radius:2px`，详见 `theme.css`。按钮复用 `.btn .btn--primary .btn--ghost .btn--sm`。

## 2. 推荐实现路线（二选一，优先 A）

### A.（优先）本地化原站运行时

1. 用脚本把原站 `index.html`（去掉 B 站壳）、`assets/index-BE8tToee.js` 以及全部依赖（models / audio / 图片 / 字体等）下载到本站本地目录（建议 `sekai-hop/` 或 `assets/sekai-hop/`）。
2. 去掉只属于 B 站外层壳的代码：上报 SDK（`toy-host.js`、`reporterPb`、`bilibili` 域名、`postMessage({ns:"toy-shell-ability"})`）、外层 iframe 通信限制、外链社交分享等；保留游戏本身逻辑。
3. 把相对资源路径改成离线可用；确认断网状态下也能打开（本地服务器环境下无外部请求）。
4. 改默认角色：原站默认是 `vs-miku`（初音未来），请改为 **`mmj-minori`（花里实乃里）**，默认组合为 `mmj`（MORE MORE JUMP!），角色选择器打开时默认选中实乃里。注意清除 / 绕过可能已存的旧角色选择 localStorage。
5. 集成进站点：建议新建 `hop.html` 作为站点外壳页（header/footer/`page-hero`），游戏本体放在本地 iframe / 容器里（或者直接嵌入），高度自适应（桌面 ≥ 700px、移动端竖向可玩）。原站的标题/结算/选角/音效/成绩卡/周榜等能力尽量原样保留。

> 现在原站的 `model.bin` 是自定义二进制格式，不是标准 glTF；原 bundle 里自带了解析代码。优先直接复用整个 bundle，不要自己逆向后只做成 2D。若确实无法本地化，按 B 路线重写并在交付里说明。

### B.（备选）重写游戏

若原 bundle 剥离 B 站 SDK 后无法运行，可用原站 3D 模型 + 贴图 + Three.js + 自定义解析来重写；同样要保留 3D 角色、31 位角色 / 6 组合选择器、原站音效 BGM 与文案。不要在没有说明的情况下退化成 2D 小人。

## 3. 我已确认的原站资产与数据（可直接使用）

### 3.1 资源路径（相对 `https://www.bilibilitoy.com/toy/sekai-jump/`）

- 主脚本：`assets/index-BE8tToee.js`；另有 `assets/interface-sounds/`、`assets/digital-audio/` 等目录（请用 DevTools Network 录制完整列表）。
- 角色模型：`models/<charId>/model.bin`（约 600 KB/角色）
- 角色贴图：`models/<charId>/tex_sd_<编号>_001_body.png`、`_eye.png`、`_mouth.png`（各约 300 KB）；`n25-miku` 额外有 `tex_acc_0685_01_C.png`
- 语音：`audio/chara/<voice>.mp3`（例如 `audio/chara/minori_1.mp3`，注意在 `chara/` 子目录下）
- 音效：`audio/soft-ui.wav`、`soft-charge.wav`、`soft-jump.wav`、`soft-land-good.wav`、`soft-land-great.wav`、`soft-land-perfect.wav`、`soft-fall.wav`；结算 BGM `audio/result-bgm.m4a`（约 3 MB）
- 图片：`combo-label.png`、`combo-label-ap.png`、`judge-good.png`、`judge-great.png`、`judge-perfect.png`、`SEKAI-Hop.jpg` 等
- 字体：原站打包在脚本 / CSS 中（需要网络录制或检查 bundle 确认具体文件）；找不到就沿用原站 fallback 或相近字体。

### 3.2 31 位角色 / 6 个组合（来自原 bundle 的 `Ud` 数据）

组合（unit）：
| unit | 名称 | 短名 | 代表色 |
|---|---|---|---|
| `ln` | Leo/need | LN | `[68,85,221]` |
| `mmj` | MORE MORE JUMP! | MMJ | `[136,221,68]` |
| `vbs` | Vivid BAD SQUAD | VBS | `[238,51,68]` |
| `wxs` | Wonderlands×Showtime | WxS | `[255,187,0]` |
| `n25` | 25时，Nightcord见。 | 25时 | `[136,68,153]` |
| `vs` | VIRTUAL SINGER | VS | `[51,204,187]` |

角色（id · 中文名 · 贴图编号 `tex_sd_xxx_001` · 语音 · 个人色）：
- `ln`：`ln-ichika` 星乃一歌 · 101 · `ichika_1.mp3` · `[51,170,238]`；`ln-saki` 天马咲希 · 102 · `saki_1.mp3` · `[255,221,68]`；`ln-honami` 望月穗波 · 103 · `honami_1.mp3` · `[238,102,136]`；`ln-shiho` 日野森志步 · 104 · `shiho_1.mp3` · `[51,221,153]`；`ln-miku` 初音未来 · 127 · `miku_leo_1.mp3` · `[51,204,187]`
- `mmj`：**`mmj-minori` 花里实乃里 · 105 · `minori_1.mp3` · `[255,204,170]` ← 默认角色**；`mmj-haruka` 桐谷遥 · 106 · `haruka_1.mp3` · `[153,204,255]`；`mmj-airi` 桃井爱莉 · 107 · `airi_1.mp3` · `[255,153,204]`；`mmj-shizuku` 日野森雫 · 108 · `shizuku_1.mp3` · `[153,238,238]`；`mmj-miku` 初音未来 · 128 · `miku_mmj_1.mp3` · `[51,204,187]`
- `vbs`：`vbs-kohane` 小豆泽心羽 · 109 · `kohane_1.mp3` · `[255,102,153]`；`vbs-an` 白石杏 · 110 · `an_1.mp3` · `[0,187,221]`；`vbs-akito` 东云彰人 · 111 · `akito_1.mp3` · `[255,119,34]`；`vbs-toya` 青柳冬弥 · 112 · `toya_1.mp3` · `[0,119,221]`；`vbs-miku` 初音未来 · 129 · `miku_vbs_1.mp3` · `[51,204,187]`
- `wxs`：`wxs-tsukasa` 天马司 · 113 · `tsukasa_1.mp3` · `[255,187,0]`；`wxs-emu` 凤笑梦 · 114 · `emu_1.mp3` · `[255,102,187]`；`wxs-nene` 草薙宁宁 · 115 · `nene_1.mp3` · `[51,221,153]`；`wxs-rui` 神代类 · 116 · `rui_1.mp3` · `[187,102,255]`；`wxs-miku` 初音未来 · 130 · `miku_wxs_1.mp3` · `[51,204,187]`
- `n25`：`n25-kanade` 宵崎奏 · 117 · `kanade_1.mp3` · `[187,102,136]`；`n25-mafuyu` 朝比奈真冬 · 118 · `mafuyu_1.mp3` · `[136,136,204]`；`n25-ena` 东云绘名 · 119 · `ena_1.mp3` · `[204,170,136]`；`n25-mizuki` 晓山瑞希 · 120 · `mizuki_1.mp3` · `[255,170,204]`；`n25-miku` 初音未来 · 131 · `miku_25ji_1.mp3` · `[51,204,187]`（`acc: true`）
- `vs`：`vs-miku` 初音未来 · 121 · 无语音 · `[51,204,187]`；`vs-rin` 镜音铃 · 133 · `[255,204,17]`；`vs-len` 镜音连 · 139 · `[255,238,17]`；`vs-luka` 巡音流歌 · 142 · `[255,153,204]`；`vs-meiko` MEIKO · 149 · `[221,68,68]`；`vs-kaito` KAITO · 155 · `[51,102,204]`

（合计 31 位；角色名可沿用原站；实乃里显示名用「花里实乃里」或保留原站「花里实乃理」都可以，默认选中必须是她。）

### 3.3 原站玩法 / 文案要点（可直接沿用或参考）

- 页面标题「SEKAI Hop · 世界跳跳」；提示「按住蓄力 · 松手跳出去」「按住画面蓄力，松手起跳 · 空格 / ↑」。
- 按住蓄力，松手起跳，蓄力越久跳得越远；台子被压扁表示蓄力程度。
- 踩中台面继续跳，踩空掉落结束。
- 中心圆彩虹 PERFECT，中圈粉色 GREAT，两者叠 COMBO（PERFECT 拿满额连击分、GREAT 按 70% 结算）；台边蓝色 GOOD，+1 分并中断 COMBO。
- 跳得越远台子越小、间距越散，有的台子会沿跳线前后移动（踩稳后停止）。
- 界面文案：「选一位搭档」「31 位角色 · 6 个组合」「开始跳跃」「视角复位」「拖动观察角色」「最高分」「声音：开」「结算 BGM：开」「制作成绩卡」「本周排行榜」「再跳一次」「换个搭档」「关于本作」等。
- 结算：本局得分、新纪录、历史最高、跳过的台子数、PERFECT / GREAT / GOOD 次数、最长 COMBO；成绩保存在此设备。
- 原站默认角色为 `vs-miku` —— **必须改成 `mmj-minori`**；其余保留。

## 4. 必须实现（P0，验收项）

1. **页面与接入**：新建 `hop.html`（标题「世界跳跳 · 花花Bot」，`<body class="page-hop">`），包含站点 `page-hero`（面包屑 `首页 > 摸摸豪斯 > 世界跳跳`、h1「世界跳跳」、描述、badges）和现有 header/footer/player/chat 壳；游戏区域可占满主内容（建议容器高度 ≥ 700px，移动端至少 70vh 以上），并保证 1440×950 与 390×844 都可用、无横向滚动。
2. **游戏本体**：完整可玩——开始界面（含最高分、声音/BGM 开关、开始）、按住蓄力松手跳跃、物理/相机、PERFECT/GREAT/GOOD/失败判定、连击与计分、难度递增（含移动台）、掉落动画、结算页（各项统计 + 再跳一次 + 返回摸摸豪斯 / 换个搭档）、本机最高分与新纪录；优先保留原站 3D 角色、模型动作与全部原站能力。
3. **31 位角色 / 6 个组合选择器**：把所有原站角色做成可选择搭档，按 6 个组合筛选；**首次进入默认选中 `mmj` / `mmj-minori`（花里实乃里）**，选角界面与游戏角色模型 / 主题 / 语音 / 名字同步切换。可以用 localStorage 记住上次选择，但没有记录时必须默认实乃里。
4. **资源本地化**：所有原站依赖（模型、贴图、音效、BGM、角色语音、图片、字体等）下载到仓库本地并离线可运行；`hop.html` 及 iframe 内不发出任何外部网络请求（不依赖 Bilibili 域名、CDN、统计 SDK）。
5. **音效与设置**：原站音效 / BGM / 语音；提供声音与 BGM 开关并写入 localStorage；音频需在用户手势后启动；页面隐藏/失焦时暂停或降噪，恢复时不卡死。
6. **响应式与可访问性**：桌面/手机布局正常；按钮可聚焦、有 `aria-label`/`aria-pressed`；Canvas 有文本说明或等价无障碍信息；`prefers-reduced-motion: reduce` 时减少花哨动效但玩法正常；`Space` / `↑` 操作阻止页面滚动。
7. **接入小游戏入口**：`games.html` 的 `.game-grid` 中新增「世界跳跳」`.game-card`（`--accent:#ff7a5c`，badge「本站自制 · 仿制」或「本站自制」，标题「世界跳跳」，卖点文案，tags，按钮「开始跳跃」→ `hop.html`）；封面 `assets/img/hop-cover.webp` 约 760×428，可用原站画面/素材或现有资源合成；把页面 badges「5 款游戏」改为「6 款游戏」并全局 grep 数量文案。
8. **回归**：圆盘导航（`T` / 点击「导航」）、页面幕布转场、主题切换、播放器、聊天入口、其他小游戏页面都不能被破坏；不要改 `theme.js` 的 6 个圆盘栏目。
9. **文档**：`changelog.html` 顶部加新版本条目（日期、版本 tag、世界跳跳小游戏）；`README.md` / `docs/` 补充说明：玩法来源、素材来源、个人自用仿制性质、目录结构、如何运行。提交前 `git status` 干净，临时文件/截图/token 不入库。

## 5. 自测清单（完成后逐项报告）

用 `python -m http.server 8000` 起静态服务，用 Chrome/Edge 无头（Playwright / CDP 均可）自测，并截图检查（桌面 1440×950 + 手机 390×844，截图仅临时用后删除）：
1. `hop.html` 无 console error；Network 面板中除本地资源外没有任何外部请求，原站资源全部本地 200。
2. 默认角色是花里实乃里（`mmj-minori`），默认组合 MORE MORE JUMP!；点开选角器能看到 31 位角色 / 6 个组合，切换到别的组合/角色后模型、名字、主题、语音切换正确；清 localStorage 后回到实乃里。
3. 鼠标按住/松开、触控按住/松开、键盘 Space / ↑ 都能起跳；`pointercancel` / 失焦不会卡住；开始、结算、再跳一次、返回入口都可点。
4. 能明显观察到 PERFECT / GREAT / GOOD 判定、COMBO 叠/断、得分与结算统计正确；踩空会掉落并进入结算；重开后归零但保留最高分和设置。
5. 刷新后最高分/设置保留；切换站点深色主题和圆盘导航不受影响；隐藏标签页再回来不卡死。
6. `games.html` 卡片、计数和封面正常；回归检查 `index.html`、`help.html`、`songs.html`、`gomoku.html`、`flap.html`、`doudizhu.html`、`ktv.html`、`changelog.html` 无 console error。
7. 性能：帧率平稳，移动端无明显卡顿；资源总量在交付说明中报告（模型 + 音频体积）。

## 6. 可选加分（若原站运行时已自带就保留）

- 成绩卡生成 / 保存、周排行榜（若原站依赖外部接口，请改为本地成绩或给本站 `server/score_api.py` 增加 `hop` 游戏并验证；不阻塞 P0）。
- 重新实现 3D 模型动画细节；原站的角色语音、判词、关于页。
- 站点外壳上的「怎么玩 / 最高分 / 入口」面板保持 MinoriBot 风格。

## 7. 禁止事项

- 不要公开再分发原站素材；不要删除 README / 注释中关于来源与「个人自用仿制」的说明。
- 不要破坏 MinoriBot 现有页面/脚本（`theme.js`、`motion.js`、播放器、聊天、其他游戏）；不要改 `server/`、`ops/`（除非做 P1 排行榜）；不要提交 `server/config.json`、`server/scores.json`、任何 token 或临时测试产物。
- 不要做需要联网才能玩的功能；不要热链原站资源（本地化后离线可玩）。
- 不要 force push。

## 8. 交付回复格式

1. 改了 / 新增了哪些文件（目录列表，标出新增素材体积）；
2. 对原站复刻到什么程度（用了原运行时还是重写；3D 模型 / 选角 / 成绩卡 / 周榜等各自状态）；
3. 默认角色与选角器如何改成实乃里的（关键位置）；
4. 自测结果（逐条对应第 5 节，标明通过 / 未通过 / 未测）；
5. 本地运行与游玩方式、已知限制、版权 / 自用说明。

## 9. 仓库锚点（先实际读取再动手）

- `flap.html` —— 站点外壳模板（header/footer/player/chat/脚本引用）
- `assets/css/theme.css`、`theme-motion.css`、`nav-dial.css`；`assets/js/theme.js`、`motion.js`
- `games.html`（`.game-grid` 卡片与计数）、`assets/img/`、`changes: changelog.html`、`README.md`
- 原站参考：`https://www.bilibilitoy.com/toy/sekai-jump/index.html` 与 `./assets/index-BE8tToee.js`（用浏览器 Network 录制完整资源清单；`Ud`/`Yd`/`Wd` 标出角色表、组合表、原默认角色 `vs-miku`）

**开始前若仓库已有同名文件或原站行为与说明不一致，以实际为准；无法确定的产品取舍按本说明 P0 优先，并在交付回复中说明。**
