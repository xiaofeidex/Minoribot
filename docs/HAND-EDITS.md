# 手改记录（直接改产物，没有源码工程）

> 这台机器上没有源码工程（无 `src\` / `tools\` / `deploy\`），所以以下都是**直接改构建产物**。
> 如果以后拿到源码，需要把这些改动同步回 `src/` 对应片段，否则下次 `build.mjs` 会覆盖掉。

## 2026-12-03

### 1. 新增 KTV 歌词页（MMJ 全 94 首）

| 文件 | 说明 |
|---|---|
| `ktv.html` | 新页面，复用站内页头/页脚/播放器/聊天窗，`?id=<musicId>` 指定曲目 |
| `assets/css/ktv.css` | 页面专属样式，只作用于 `.page-ktv`，**未改 `main.css`** |
| `assets/js/ktv.js` | 播放 / 歌词 / 卡面 / 双行字幕逻辑 |
| `assets/data/ktv/<id>.json` | 94 首歌的歌词（来自 unipjsk 的 sekai-lyrics 数据） |
| `assets/data/ktv-index.json` | 歌曲索引，94 首（曲名 / 作曲 / 曲绘 / 音源 / introSkip） |
| `assets/data/ktv-cards.json` | 卡面池，26 个角色 / 306 张（`member_cutout`） |
| `assets/data/ktv-colors.json` | 26 个角色的中文名 / slug / 官方形象色 |
| `assets/img/avatars/*.png` | 26 个圆形头像（96×96，来自游戏 SD 立绘） |

- 页面入口：`/ktv.html?id=<id>`；不带参数时默认 550（shake it!）
- 数据构建方法与「全曲库」扩展方案见 `docs/ktv-kit/`（含脚本与任务书）
- 未改动其它页面

### 2. KTV 字幕：日文多人句改成「单字分色」

| 文件 | 改动 |
|---|---|
| `assets/js/ktv.js` | `renderSegment` 新增 `byCharacters()`：一个 segment 有多个演唱者、且文本没有空格（日文）时，按「字 / 注音组」轮流取演唱者颜色；有空格（英文）仍按词分配 |
| `assets/css/ktv.css` | 单字 span 之间不加字距（`.ktv-char`） |

### 3. KTV 字幕：多人同句 → 整句按应援色上下渐变

| 文件 | 改动 |
|---|---|
| `assets/js/ktv.js` | `lineGradient()`：按演唱者出场顺序生成 N 等分的竖向渐变（`--lg`），加 `.is-linegrad`；去掉之前「每个字各自上下渐变」的 `--cg1/--cg2` 与 `lighten()` |
| `assets/css/ktv.css` | `.is-linegrad .ktv__text` 用 `background-image: var(--lg)` + `background-clip:text`；行内子元素全部透明化；`text-shadow: none` |

### 3b. KTV 字幕：改成「字上下渐变」（已废弃）

| 文件 | 改动 |
|---|---|
| `assets/js/ktv.js` | 新增 `lighten()`；每个 segment chunk 额外输出 `--cg1`（上端色）/`--cg2`（下端色） |
| `assets/css/ktv.css` | 字幕 span 用 `linear-gradient(180deg)` + `background-clip:text` 做上下渐变；**必须 `text-shadow:none`**，否则白色描影会把渐变冲淡；注音 `rt` 保持实色 |

### 3c. 全曲统一切到「世界版」+ 分词兜底

| 文件 | 改动 |
|---|---|
| `assets/data/ktv/*.json` | 10 首重新生成：歌词原本是 vs / an / af 版，统一改成 sekai 版（音频与演唱者） |
| `assets/data/ktv-index.json` | 这 10 首带 `"segFallback": true` |
| `docs/ktv-kit/scripts/build_all.py` | `build_all.py` 增加 sekai 版本优先级 + 兜底重写 performers/segments |

- 受影响的 10 首：10 / 11 / 188 / 354 / 361 / 366 / 400 / 730 / 742 / 797
- 这些歌的**逐句分词**公开数据里没有（pjsk.moe 只有歌词文本），所以每行按「世界版全员」上色

### 3d. 9 首改用「世界版分词」（pjsk.moe 背后的接口）

| 文件 | 改动 |
|---|---|
| `assets/data/ktv/{10,11,188,354,361,366,400,730,742}.json` | performers / segments / ruby / translation 换成 SEKAI Version 的逐句分词；时间轴沿用原文件 |
| `docs/ktv-kit/scripts/fetch_sekai_lyrics.py` | 新增：从 `translation.exmeaning.com/.../music_<id>.json` 取 `kind == "sekai"` 的版本并覆盖 |

- 现在 94 首里 **93 首**都有真实世界版分词
- 只剩 **797 ラプラスショコラ** 没有（该曲在世界版渲染数据里没有演唱者标注），继续用全员兜底

### 3e. 前奏跳过的兜底

| 文件 | 改动 |
|---|---|
| `assets/js/ktv.js` | 抽出 `applyIntroSkip()`，在 `loadedmetadata / canplay / durationchange / play` 和进页面时（含 400ms、1500ms 两次补调）都执行；缓存命中导致事件错过时也能把播放点挪到 `introSkip` 并刷新时间显示 |

### 3f. 修 361《きゅうくらりん》第 56 秒两句颠倒

| 文件 | 改动 |
|---|---|
| `assets/data/ktv/361.json` | 重生成：按**行号**对齐（不是按文本），时间轴取 jp-master 原始文件；顺序变成 空っぽが埋まらないこと → 全部ばれてたらどうしよう（与官方一致） |
| `docs/ktv-kit/scripts/fix_by_index.py` | 新增：专门修「副歌有重复句导致按文本对齐配错」的歌 |
| `docs/ktv-kit/scripts/fetch_sekai_lyrics.py` | 行数一致时改为按行号对齐，避免同类问题 |

### 3g. 用游戏版 LRC 校正全曲时间轴

| 文件 | 改动 |
|---|---|
| `assets/data/ktv/*.json`（80 首） | start/end 改为按 `game.lrc` 重排（字符流插值），`timingSource: "game.lrc"` |
| `docs/ktv-kit/scripts/retime_from_lrc.py` | 新增：拉 `lyrics/<id4>/game.lrc`，按字符位置重算每行时间 |

- 修掉「两句共用一个时间点 → 前一句一闪而过」的问题（361 的 0:56 与 1:31 都属此类）
- 另 14 首因 LRC 缺失/文本差异大未重排：11, 13, 252, 405, 431, 494, 530, 550, 554, 57, 621, 629, 693, 764
- 重建了 `ktv-index.json`（introSkip 依赖首句时间）

### 3h. 修「同时开始的多句被顶掉」（MOTTO!!! 少句）

| 文件 | 改动 |
|---|---|
| `assets/js/ktv.js` | 新增 `groupAt()`：同一时刻（相差 <0.15s）开始的多句归为一组，字幕里合并成一行显示；`setCurrent` 改为接收行号数组 |
| `assets/data/ktv/{405,57,252,431,530,764}.json` | 按 `game.lrc` 的文本+时间轴重建（我们的转录和官方差异太大），分词按相似度继承 |

- 405 原来 44 行里有 7 处「多句同一时间点」，导致 ハイタッチ / みんなすごい 等句子在字幕里根本轮不到显示；现在 45 行全部按 LRC 顺序出现
- 551 之后索引已重建

### 3i. 预读行显示窗口（682「1:13 多一句」）

| 文件 | 改动 |
|---|---|
| `assets/js/ktv.js` | `groupAt()`：预读行只在下一句开始前 **2.5 秒**内出现；下一句文字和当前句完全相同时不预读 |

- 682 的数据与 unipjsk 完全一致（都是 29 行、同一句在 1:06 与 1:12 各出现一次），问题出在显示逻辑：下一句在 1:20 却从 1:12 就一直挂在预读行上

### 4. 歌曲一览：点曲绘 → 进 KTV

| 文件 | 改动 |
|---|---|
| `assets/js/songs.js` | 点曲绘原来是「播放 / 暂停」，改为跳转 `ktv.html?id=<id>`；同步改 aria-label，删掉已失效的 jackets.href 赋值 |
| `songs.html` | 首屏文案补一句「点曲绘进去唱 KTV 歌词」；`songs.js` 版本号 → `?v=mw7aboe4` |

### 5. 使用帮助 · 抓包教程补链接

| 文件 | 改动 |
|---|---|
| `help.html` | `#capture` 一节：第 2 步文案改为 HarukiProxy V3；底部按钮区新增「Android 抓包教程（HarukiProxy V3）」「全部抓包方式」两个外链 |

- 新增外链：`https://neo.haruki.seiunx.com/haruki-proxy/android.html`、`https://neo.haruki.seiunx.com/haruki-proxy/`

---

## 2026-12-04

### 6. KTV 前端视觉重构 + 新建全曲点歌台（前后端分工 · 前端部分）

| 文件 | 改动 |
|---|---|
| `ktv.html` | 重构页面结构：去掉冗余大 Hero 改为紧凑顶部面包屑+操作栏；曲目头补齐动态版本/团体/全员兜底徽章及「上一首 / 下一首」；新增「快速换歌」侧滑抽屉；控制栏升级为可拖动进度条（带前奏起唱区间标示与悬浮时间预览）、音量静音控制与胶囊式「注音/译文/罗马音」开关；歌词表头新增演唱者图例（点击筛选对应角色歌词）与「回到当前句」按钮；资源版本号更新至 `ktv.css?v=28` / `ktv.js?v=27` |
| `ktv-list.html` | 新增 KTV 全曲点歌台页面：读取 `assets/data/ktv-index.json`，支持曲名/作曲/编号搜索（`/` 快捷键）、6 团+版本筛选、排序、随机点歌、分批渐进渲染（适配 726 首全曲库） |
| `assets/css/ktv.css` | 全面重绘浅色/深色主题视觉，仅作用于 `.page-ktv` 与 `.page-ktv-list`（未改 `main.css`）；新增柔焦曲绘氛围底、随当前演唱者应援色联动的舞台环境光、**非演唱角色保留彩色+暗淡微柔焦景深（去掉黑白滤镜）**、双层 KTV 左→右扫色层、移动端 390px 窄卡防截断圆点优化与 `prefers-reduced-motion` 支持；播放页隐藏冲突的悬浮背景音乐唱片 |
| `assets/js/ktv.js` | 严格保留全部渲染规则（括号不拆、日文单字分色、多人 180° 竖向渐变无描影、双行交替+2.5s 预读、同时间句合并、前奏三处兜底、`getBoundingClientRect` 居中滚动），新增全 26 角色内置兜底 + GUMI 等客串演唱者舞台支持、**60fps 句内卡拉OK扫色进度（260 首含 `words[]` 走逐字精确插值，其余 466 首按句起止平滑扫色，并兼容多行逐行 polygon 扫色）**、深色渐变变量 `--lg-dark`、播放时自动暂停站内 `HHPlayer`、拖动进度条、音量/开关偏好持久化、卡面与曲绘断网降级、快速换歌抽屉 |
| `assets/js/ktv-list.js` | 新增点歌台脚本（48 首分批 + `IntersectionObserver` 自动加载、搜索/筛选/排序/随机点歌） |
| `songs.html` | 首屏徽章区新增「KTV 全曲点歌台」跳转按钮（`ktv-list.html`） |
| `docs/CODEX-HANDOFF.md` | 新增前后端分工与 JSON 数据契约文档 |

### 7. KTV 全曲库 726 首数据构建与运维加固（Codex 侧）

- 全站 726 首入库（`assets/data/ktv/*.json` + `assets/data/ktv-index.json` 含 `unit` 7 分类标签与 `vocalType`），新增校验脚本 `docs/ktv-kit/scripts/verify_data.py`。
- `web.config` 补充 `<hiddenSegments><add segment="server" /></hiddenSegments>`；`ops/restart.ps1` 升级为命令行匹配 + `taskkill /T /F` 杀进程树（保留 UTF-8 BOM）。

### 8. KTV 进阶交互 + 官方 BPM 同步 + 全站 726 首 100% 音节级逐字轴

| 文件 | 改动 |
|---|---|
| `ktv.html` / `ktv-list.html` | 静态资源版本号更新至 `ktv.css?v=31` / `ktv.js?v=33`；舞台字幕区新增 `#ktv-countdown` 4 拍起唱倒数圆点（采用透明显隐占位，杜绝显隐时歌词上下跳动） |
| `assets/css/ktv.css` | 非演唱卡面移除黑白滤镜改为彩色暗淡微柔焦景深；独立右上角 `button.ktv-cast__swap` 换卡按钮；点击角色卡本体触发全网页范围演唱会荧光打 call 特效（`.ktv-fx-screen` + 扩散波纹 + 18 颗四叶草/星芒/音符粒子 + 浮出角色气泡）；双层 KTV 逐字扫色与 4 拍倒数圆点打拍灭灯波纹动效（`@keyframes ktv-beat-drop`） |
| `assets/js/ktv.js` | 鼠标悬停卡面区自动锁布局（只切换清晰/亮暗与发光边框，移出后平滑跟进，彻底防止换卡按钮跑位）；暂停单击歌词仅定位预览不起播（双击起播）；仅对含真实 `words[]` 的行启用逐字扫色，并加入**零延迟平滑缓冲扫色**（亚帧平滑时钟 + 连唱字间延音自动桥接 + `±160ms` 零相位对称高斯缓冲核 + `35ms` 音频管线视觉前瞻 + 居中 6% 液态羽化前沿 + 换行行数缓存）；4 拍倒数圆点按**植树问题**严格同步官方 `bpm` 与首字真实开唱点（提前 1 拍全亮准备 → 4 拍依次爆闪熄灭 → 末灯灭后等满 1 拍正好开唱，前奏跳过点自动留足 4.75 拍空间） |
| `docs/ktv-kit/scripts/backfill_words.py` | 新增：从 `jp-master` 回填 611 首原有逐字轴，并修复 `550 shake it!` 等 7 首被 `game.lrc:line` 切坏的时间轴（同时修复 `fetch_sekai_lyrics.py` 保留 `words[]`） |
| `docs/ktv-kit/scripts/fetch_bpm.py` | 新增：从官方谱面文件（`music_score/<id4>_01/easy`）提取 725/726 首精确 BPM 写入 `ktv-index.json` |
| `docs/ktv-kit/scripts/align_words_gpu.py` | 新增：基于本机 RTX 4070 SUPER + `mms-300m-1130-forced-aligner` 跑单句窗口约束 CTC Viterbi 强制对齐（评测 `#10` 中位误差 47.9ms、`#22` 72.7ms），78.6 秒零失败补齐剩余 115 首（3,464 行），并内置 `--sanitize-only` 清洗重复喊词双峰断层（含 `550` 第 15/23/36 行等 73 处异常断层）与 974 处句尾越界拖尾，达成全站 **726 / 726 首 100% 真实逐字轴** |

---

### 9. 全曲库并入「歌曲一览」，取消独立点歌台（2026-12-04）

| 文件 | 改动 |
|---|---|
| `songs.html` | **用原 `ktv-list.html` 重建**：h1「歌曲一览」、面包屑 首页 > 歌曲一览、说明文案改写、去掉「MMJ 难度一览」按钮与页脚重复的「KTV 点歌台」条目；`body` 用 `page-songs`；脚本改为 `main.js` + `chat.js` + `ktv-list.js?v=1`（不再加载 `songs.js`） |
| `ktv-list.html` | 改为**跳转页**（`meta refresh` + `location.replace` + `canonical` + `noindex`），旧链接/书签不 404 |
| `assets/css/ktv.css` | 点歌台样式作用域 `.page-ktv-list` → **`.page-songs`**（62 处）；版本 `v=31` → `v=32`（`songs.html` / `ktv.html` 同步引用） |
| `ktv.html` | 所有返回链接 `ktv-list.html` → `songs.html`；文案「返回点歌台」→「返回歌曲一览」；面包屑改为 首页 > 歌曲一览 > 曲名；`ktv.js?v=33` → `v=34` |
| `assets/js/ktv.js` | 两处「点歌台」提示文案改为「歌曲一览」 |
| `assets/js/ktv-list.js` | 头部注释更新（页面名改为 songs.html） |

- `assets/js/songs.js` 目前**不再被任何页面引用**（文件保留，便于回滚）
- `assets/data/music.json` 仍被 `main.js` / `ktv.js` 兜底使用，**不要删**

### 10. 歌曲数量对齐官方 738 首 + 恢复谱面跳转（2026-12-04）

| 文件 | 改动 |
|---|---|
| `assets/data/ktv-index.json` | 按官方 master 重建：**738 首**（= musicTags 745 − limitedTimeMusics 7）；新增 `tags[]`（多团体归属）、`difficulties[]`（easy..master 等级与物量）、`chartBgm`；14 首纯音乐标 `noLyrics` |
| `docs/ktv-kit/scripts/rebuild_index.py` | 新增：一键重建索引（官方标签 / 难度 / 谱面音源），替代旧 build_all 的索引生成 |
| `assets/js/ktv-list.js` | 团体筛选改为**多标签归属**；卡片新增 5 档难度标签（可点选）+「谱面」跳转（chartview 预览）；纯音乐卡片显示「纯音乐 / 无歌词」且不可进 KTV |
| `assets/css/ktv.css` | 新增难度标签 / 谱面链接 / 纯音乐卡片样式；`v=32` → `v=33` |
| `songs.html` | `ktv-list.js?v=1` → `v=2` |

**数量对齐结果（与 unipjsk 完全一致）**

| | 我们 | unipjsk |
|---|---|---|
| 全部 | 738 | 738 |
| VIRTUAL SINGER | 477 | 477 |
| MORE MORE JUMP! | 94 | 94 |
| Leo/need | 93 | 93 |
| Vivid BAD SQUAD | 93 | 93 |
| Wonderlands×Showtime | 92 | 92 |
| 25時、ナイトコードで。 | 92 | 92 |
| 其他 | 51 | 51 |

- 之前 726 首 / MMJ 82 的原因：① 按演唱角色推断 unit（39 首错标）② 14 首纯音乐因无歌词被跳过 ③ 混入 2 首限时下架曲（388、709）
- 谱面链接规则：`chartview.unipjsk.com/preview?musicId=&sus=music_score/<id4>_01/<diff>&bgm=<vs_id4_01 或 in_id4_01>&cover=<曲绘>&offset=9000&playLevel=...`

### 11. KTV 卡面：去掉右上角「换卡」按钮，恢复点击卡面换卡（2026-12-04）

| 文件 | 改动 |
|---|---|
| `assets/js/ktv.js` | 删除 `button.ktv-cast__swap` 及其事件；卡面本体 click / Enter / Space → 换一张随机卡面；应援打 call 特效移到**角色名**上（点名字触发，不冲突）；`v=34` → `v=35` |
| `assets/css/ktv.css` | 删除 `.ktv-cast__swap` 全部样式（桌面 + 手机端媒体查询），`v=33` → `v=34` |
| `ktv.html` | 提示文案改为「点击歌词定位（双击起播） · 点击卡面换卡 · 点角色名应援」 |

- 换卡逻辑复用 `pickCard(cid, currentAsset)`，避免换到同一张
- 手机端同样生效，无横向溢出

### 12. 换卡同时应援 + 未演唱卡面改灰度（2026-12-04）

| 文件 | 改动 |
|---|---|
| `assets/js/ktv.js` | 点击卡面 = **换卡 + 同时触发应援打 call 特效**（原来只换卡、应援挂在角色名上，已移除名字上的绑定）；`v=35` → `v=36` |
| `assets/css/ktv.css` | 未演唱卡面 `brightness(.62) saturate(.88) blur(1.8px)` → **`grayscale(1) brightness(.74)`**（去掉模糊，改灰度）；悬停 `grayscale(.85) brightness(.86)`；演唱中 `grayscale(0)` 全彩；`v=34` → `v=35` |
| `ktv.html` | 提示文案改为「点击歌词定位（双击起播） · 点击卡面换卡并应援」 |

- 舞台背景那层 `blur(42px)` 是氛围光晕，与卡面无关，保留

### 13. 多人同句渐变配色与单人句对齐（2026-12-04）

| 文件 | 改动 |
|---|---|
| `assets/js/ktv.js` | `buildGradientStops()`：浅色主题 `shade(color, 0.22)` → **`shade(color, 0.08)`**（与单人句 `--co` 完全一致）；深色主题 `lift(color, 0.12)` → **原色 `color`**（与深色单人句 `--c` 一致）；`v=36` → `v=37` |

- 原来多人句比单人句多压暗 14%，看起来"颜色变深、不是应援色"；现在两种句子的取色规则统一
- 实测：《ノーモアフィクション》多人句渐变 `#EB9CBC`（愛莉）/`#8DDDBC`（雫），与同曲单人句 `rgb(141,219,188)` 一致；3 人句 `#EB5E8D / #00ACCB / #2FBCAC` = 三色各压暗 8%
- 未演唱部分仍是 `--base` 30% 透明度（卡拉OK进度），不是配色问题

### 14. 歌词配色改 100% 官方应援色 + 黑色描边（2026-12-04）

| 文件 | 改动 |
|---|---|
| `assets/js/ktv.js` | `textColorOf()` / `overlayColorOf()` / `buildGradientStops()` 全部返回**官方原色**（去掉 26% / 8% / 22% 的压暗）；`v=37` → `v=38` |
| `assets/css/ktv.css` | 新增黑色描边：`.ktv__row.is-current .ktv__text { -webkit-text-stroke: var(--lyr-stroke, 2.6px) rgba(26,18,30,.85); paint-order: stroke fill }`；注音 `rt` 描边取 45%；歌词列表当前行 `.ktv-line__jp` 描边 1.3px/.62；深色主题描边 `rgba(12,8,16,.85)`；`v=35` → `v=36` |

- 描边用 `paint-order: stroke fill`，描边压在字形下层，笔画不会变细
- 粗细试过 1.15px（太细）/ 4px（太粗、吃掉颜色），最终 **2.6px**
- 卡拉OK 未唱层（`.ktv__text--base`，30% 透明度）自动继承描边，随进度一起淡出淡入
- 可读性由描边保证后，颜色终于等于官方应援色：愛莉 `#FFAACC`、雫 `#99EECC`、多人渐变 `#FFAACC → #99EECC`

### 15. 描边改到「叶子字形」上 + 幽灵层也描边（2026-12-04）

| 文件 | 改动 |
|---|---|
| `assets/css/ktv.css` | 描边从 `.ktv__text`（外层）移到 `.ktv-seg`（叶子字形）和 `rt`；`--lyr-stroke: 2.2px`、`rgba(26,18,30,.86)`；幽灵层恢复描边、透明度 0.34；`v=39` → `v=41` |

**为什么要移到叶子层**：外层 `.ktv__text` 里已经有一堆 `<span class="ktv-seg">`，
描边写在容器上时，容器和每个内部 span 会各画一次描边 → 同一条笔画画两遍，
出现「双轮廓 / 重影」，而且多人句（渐变 + 双层结构）比单人句更明显。

**幽灵层（`.ktv__text--base`，未唱部分）也描边**：之前为了消除重影把它关掉了，
现在描边只画一遍，已唱/未唱都能有干净的轮廓。

**描边粗度的取舍**（实测同一字号 34px）：

| 描边 | 观感 |
|---|---|
| 1.15px | 太细，轮廓几乎看不见 |
| **2.2px** | 轮廓清楚，填色（官方应援色）还能看到，幽灵层也清晰 |
| 2.8px | 轮廓更重，填色开始被吃掉 |
| 4px | 填色基本被盖光，字变成纯黑块 |

改宽度只需动 `.page-ktv .ktv__row.is-current { --lyr-stroke: 2.2px }` 一个值。

### 16. 字幕区背景改为「卡面倒影 + 虚化」，描边改柔和（2026-12-04）

| 文件 | 改动 |
|---|---|
| `ktv.html` | `.ktv__overlay` 内新增 `<div class="ktv__reflection" id="ktv-reflection">`；`ktv.js?v=40/41`、`ktv.css?v=42` |
| `assets/js/ktv.js` | 新增 `syncReflection()`：把当前卡面图复制到倒影层（宽度跟随演唱者放大），在 `buildCast` / 换卡 / 切演唱者时同步；带变更缓存，避免每句重建闪烁 |
| `assets/css/ktv.css` | 倒影层：`filter: blur(20px) saturate(1.35)`、`opacity: .72`、单图 `transform: scaleY(-1)` 做镜像、向下 mask 淡出；字幕行 `z-index: 1` 压在倒影上。描边从 2.2px/86% 调柔到 **1.9px / 60%**（`rgba(38,28,46,.6)`） |

**为什么要单图翻转**：一开始给容器加 `scaleY(-1)`，容器会翻到面板外面（实测渲染到 y=423，面板从 y=585 开始），被 `overflow:hidden` 裁掉只剩 1px。改成每张 `img` 自身 `scaleY(-1)` 后，镜像内容仍在盒子里。

- 倒影用的是卡面**彩色原图**（不是灰度后的显示效果），所以非演唱角色也会贡献颜色，和参考站一致
- 有了彩色虚化背景衬托，描边可以调浅，不再需要压到发黑

### 17. 合并两版精华：卡面倒影 + 双层动漫描边大字 + `.ktv-rb` 修复注音吞色（2026-12-04）

| 文件 | 改动 |
|---|---|
| `ktv.html` / `songs.html` | 保留 738 首全曲库并入 `songs.html`、5 档难度与谱面跳转、`#ktv-reflection` 卡面倒影、点击卡面换卡并应援；清理 `ktv.html` 页脚重复的「歌曲一览」条目；资源版本号升级至 `ktv.css?v=45` / `ktv.js?v=44` |
| `assets/css/ktv.css` | 在上方卡面实时倒影（`.ktv__reflection`）上叠加细腻演唱会网点层（`.ktv__overlay::before`）；将舞台歌词升级为**双层动漫描边结构**（底层 `.ktv__text--base` 纯白字心 + `paint-order: stroke fill` 深色外描边 `--lyr-stroke: 5.0px` + 柔光外晕，顶层 `.ktv__text--fill` 零描边 100% 纯正官方应援色丝滑扫色，彻底杜绝双轮廓/重影与未唱灰糊）；预读下一句升级为纯白字心+清晰深色外描边，且字号与当前句协调（`1.92rem` vs `2.12rem`）、行槽 `min-height: 4.1rem` + `.ktv__stage-trans.is-empty` 透明占位，切句全程 0px 跳动；多人渐变绑在 `.ktv-rb` 与 `rt` 各自独立 `inline` 字心盒子上；**卡面动效全链路拉齐**：去掉与主线程 `flex-grow` 产生 1~2 帧相位错位的 `img transform:scale`，统一卡框/滤镜/描边/名签/倒影为同一条 `0.42s cubic-bezier(0.25, 1, 0.5, 1)` 曲线，卡面区高度调至 `330px`、`is-singing` `flex-grow: 1.8` 避免 `338×338` 正方形卡面半途突兀缩放 |
| `assets/js/ktv.js` | 保留点击卡面「换卡 + 应援」；升级 `syncReflection()` 为**就地更新 `flexGrow` 与 `src`**（不再 `innerHTML` 销毁重建），并与悬停锁布局联动，实现倒影与上方卡面同速丝滑同步滑动；合入 `.ktv-rb` 正文/注音分箱渲染与 `vividColor()`/`buildGradientStops()` 独立色带算法（彻底根治多人同句「注音吞掉首位角色粉色」与折行偏色）；`groupAt()` 新增短换气保持逻辑（`<1.8s` 呼吸间隔保持旧句直至下句无缝接棒，彻底消除如 `Tell Your World` `0.46s` 间隙中旧句/角色卡闪没跳变的问题）；并在 `state.songs` 中过滤 `noLyrics` 纯音乐，确保上一首/下一首/快速换歌抽屉/随机一首只切有歌词的 724 首 KTV 曲目 |

### 18. 更新日志补 v2.0（2026-12-04）

| 文件 | 改动 |
|---|---|
| `changelog.html` | 顶部新增 **v2.0 / 2026-12-04**「KTV 全曲库上线：738 首都能唱了」，7 条精简说明；原 v1.9 条目去掉 `tl-item--current` 高亮 |

- 内容覆盖本轮：738 曲对齐、歌曲一览并库、难度标签+谱面跳转、字幕双层描边与应援色、卡面倒影背景、点卡面换卡+应援、`/server/` 屏蔽

### 19. 一句里「主句 / 括号副歌」分开上色（2026-12-04）

| 文件 | 改动 |
|---|---|
| `assets/js/ktv.js` | `renderSegment()` 里按**本分段自己的演唱者**生成渐变（`segSingers`），挂到该段每个 `.ktv-seg` 上（`is-lg` + 内联 `--lg`）；取消 `renderOverlay` 里的整行级渐变（原来 `lineSingers(line)` 把整句所有演唱者并集 → 整行一个合唱色带） |
| `assets/css/ktv.css` | 渐变选择器 `.ktv__row.is-linegrad .ktv__text--fill .ktv-rb/rt` → `.ktv__row .ktv__text--fill .ktv-seg.is-lg .ktv-rb/rt`；`v=45` → `v=46` |
| `ktv.html` | `ktv.js?v=44` → `v=45`，`ktv.css?v=45` → `v=46` |

**问题**：《モア！ジャンプ！モア！》这类歌一行里常有两段——
`気づいたら動き出したストーリー`（遥一个人唱）+ `（いちにーさんはい！）`（全员喊）。
原逻辑把整行所有演唱者取并集做成一个 5 色竖向渐变，整句看起来就是「全员合唱」。

**现在**：主句 = 遥的 `#99CCFF` 单色，括号部分 = 全员 5 色竖向渐变，两段各自独立。
单段多人同句（真正的同时合唱）行为不变。

- 数据本身没问题（`segments[].performerIds` 一直是分开的），纯粹是渲染层把整行并了

### 20. 卡面高亮跟随「当前正在唱的那一段」（2026-12-04）

| 文件 | 改动 |
|---|---|
| `assets/js/ktv.js` | 抽出 `applyActiveCasters(pids)`（点亮卡面 + 舞台氛围光，带 `castKey` 去重）；新增 `lineHasMixedSegments()` / `segmentPidsAt(line, p)`；`setCurrent` 只点亮**第一段**的演唱者；`updateKaraokeSweep` 里按扫色进度 `p` 所在的分段切换卡面；`v=45` → `v=46` |

**问题**：《モア！ジャンプ！モア！》这种「主句 1 人 + 括号副歌全员」的行，字幕已经按段分色了，
但卡面仍是整行并集 → 5 张卡整句都亮着，等于还是「合唱」。

**现在**：主句阶段只亮主唱那张卡（其余灰度），扫色推进到括号部分才整排亮起。

- 单段多人同句（真·同时合唱）行为不变，仍是一起亮
- 每帧只在「分段变了」时更新一次（`castKey` 比较），不产生 DOM 抖动

### 21. 未唱卡面：黑白照 → 暗色「关灯」（2026-12-04）

| 文件 | 改动 |
|---|---|
| `assets/css/ktv.css` | `.ktv-cast__item > img` 未唱 `grayscale(1) brightness(.74)` → **`brightness(.4) saturate(.85) contrast(.96)`**（保留色彩、整体压暗）；悬停 `grayscale(.85) brightness(.86)` → `brightness(.62) saturate(.96) contrast(1)`；演唱中 `grayscale(0) brightness(1.02) saturate(1.05)` → `brightness(1.02) saturate(1.05)`；新增深色主题覆盖 `brightness(.55) saturate(.9) contrast(.98)`；`v=46` → `v=47` |

- 反馈：未唱角色用黑白照观感差；改成"关灯站位"——颜色还在，只是暗下去，亮的演唱者一眼跳出来
- 深色主题单独提亮一档（0.55），否则整排会糊成黑块

### 22. 双行字幕不留白 + 切歌不再闪上一首（2026-12-05）

| 文件 | 改动 |
|---|---|
| `assets/js/ktv.js` | `groupAt()`：取消「预读行只在下一句 2.5s 内出现」和「下一句文字相同就不预读」两条限制，**始终显示下一句**；间奏/前奏里也不再留空行；`v=46` → `v=47` |
| `ktv.html` | 静态头部由 `shake it!` 的内容改成占位（`载入中…`、空 badges / sub、曲绘 `display:none` 等 JS 填），避免切歌时先闪一下上一首（默认 550）的信息 |

**问题 1**：KTV 是一句接一句，但原来下一句要等到开场前 2.5s 才出现，空档期另一行是空的。
**问题 2**：`ktv.html` 的静态 HTML 里写死了 `shake it!`（默认曲目 550）的标题/徽章/曲绘，
切歌时浏览器先渲染静态内容，JS 拉到索引后才替换 → 有一瞬间看到 shake it!。

- 时间轴数据完全没动，只改渲染层的"显示哪一句"
- 切歌导航本身没问题（实测 99 → 100 直接跳转，无中间页）

### 23. KTV 卡面池扩充：每个角色的全部四星卡（2026-12-08）

| 文件 | 改动 |
|---|---|
| `assets/data/ktv-cards.json` | 306 张 → **889 张**（26 角色；其中四星 764 张），16.9 KB → 47.6 KB |
| `docs/ktv-kit/scripts/fetch_4star_cards.py` | 新增：拉 `sekai-master-db-diff/cards.json`，筛 `rarity_4`，HEAD 校验 `member_cutout/<asset>/normal.png`，与现有池合并去重 |

- 四星总量 771 张 / 26 角色，池内已收 **764 张**（98.6%）
- 差的 7 张在 CDN 上 `member_cutout` 仍是 404（新卡尚未上架 cutout）：`res001_no054`、`res008_no057`、`res010_no055`、`res013_no057`、`res017_no056`、`res021_no054`、`res025_no058`
- 原有的生日卡 / 三星卡保留（池子是「四星全收 + 原有其它」），卡片是随机换的，四星占比更高
- 卡面仍是外链 `assets-esa.unipjsk.com`，不占包体；`ktv.js` 的 `getJSON` 用 `cache: "no-cache"`，JSON 更新后刷新即生效

### 24. 曲库更新到 741 首 / 区分「纯音乐」与「待补歌词」（2026-12-11）

| 文件 | 改动 |
|---|---|
| `assets/data/ktv-index.json` | master 7.1.0.103 → **7.2.0.11** 重建：738 → **741 首**，新增 769《PERFECT GREEN。》、837《ミューテーション》、841《ダンサーインザバニー》 |
| `docs/ktv-kit/scripts/rebuild_index.py` | 无歌词文件时区分：`instrumental` → `noLyrics`（纯音乐）；有唱但歌词未上架 → **`pendingLyrics`** |
| `assets/js/ktv-list.js` | 卡片对 `pendingLyrics` 显示「待补歌词」徽章 + 「歌词待补」，不可点进 KTV；`v=2` → `v=3` |
| `assets/js/ktv.js` | 上一首/下一首/快速换歌列表过滤掉 `pendingLyrics`；`v=47` → `v=48` |
| `assets/data/ktv-cards.json` | 补跑四星脚本：889 → **892 张**（+3 张新四星） |
| `changelog.html` | 新增 **v2.1 / 2026-12-11** 条目；v2.0 降为普通条目 |

**新歌现状**：三首都是真·有唱曲（769/841 有 sekei 版、837 只有 VS 版），但 jp-master 歌词索引、sekai-lyrics 的 game.lrc、exmeaning 里 837/841 都还没有数据（769 只有分词没有时间轴），所以先标「待补歌词」。
等上游出词后：
`build_all.py --ids 769,837,841` → `retime_from_lrc.py --ids ...` → `rebuild_index.py`

**踩坑**：`build_all.py --ids <新歌>` 在歌词不存在时会把索引整体写成 0 首（它是"重建索引"语义），所以别在有内容时随便跑它；重建索引用 `rebuild_index.py`。

### 24b. 修复「所有卡片都点不进去」（2026-12-11）

**事故**：第 24 节那次重建索引时，`build_all.py --ids` 先把 `ktv-index.json` 写成了 0 首（索引被清空），
紧接着再跑 `rebuild_index.py` 时「从旧索引继承 `lines / introSkip / bpm`」这一步拿到的是空索引 →
741 首的 `lines` 全变成 0 → 前端 `playable = lines > 0` 判定全部失败 → 每张卡都渲染成 `<div>`，点不动。

**修复**

| 文件 | 改动 |
|---|---|
| `assets/data/ktv-index.json` | 从 `C:\huahua-backup-20261211\ktv-index.json` 回填 `lines / introSkip / bpm`，并对有歌词文件但缺字段的曲子直接从歌词 JSON 里数句数、算前奏跳过 → 724/741 首恢复（17 首 = 14 纯音乐 + 3 待补歌词） |
| `docs/ktv-kit/scripts/rebuild_index.py` | 加兜底：旧索引没有对应字段时，从 `assets/data/ktv/<id>.json` 直接数 `lines` 并算 `introSkip`，避免再被"空旧索引"带崩 |

验证：741 张卡 → **724 张可点**（`<a href="ktv.html?id=...">`）、17 张不可点（徽章「纯音乐」/「待补歌词」）；
点第一张 → `ktv.html?id=1`，20 行歌词正常；`introSkip` 恢复（shake it! 7.01s 起播）。

### 25. 默认排序改「按编号倒序」+ 复查新歌歌词（2026-12-12）

| 文件 | 改动 |
|---|---|
| `assets/js/ktv-list.js` | 排序默认分支 `a.id - b.id` → **`b.id - a.id`**（新曲在前）；`v=3` → `v=4` |
| `songs.html` | 排序下拉文案「按编号（默认）」→「按编号（新 → 旧）」 |

**新歌歌词复查**（master 仍是 7.2.0.11）：

| 数据源 | 769 PERFECT GREEN。 | 837 ミューテーション | 841 ダンサーインザバニー |
|---|---|---|---|
| jp-master 歌词（726 首） | ❌ | ❌ | ❌ |
| sekai-lyrics `game.lrc` | ❌ | ❌ | ❌ |
| exmeaning（moesekai） | ✅ 16 行分词 + 演唱者，**但无时间轴** | ❌ | ❌ |

- 三首暂时都进不了 KTV；769 只差时间轴，等上游补 `game.lrc` / jp-master 歌词即可构建

### 26. 三首新曲歌词装载完成（2026-12-13）

| 文件 | 改动 |
|---|---|
| `assets/data/ktv/{769,837,841}.json` | 新生成：769《PERFECT GREEN。》12 行、837《ミューテーション》11 行（带逐字轴）、841《ダンサーインザバニー》33 行 |
| `assets/data/ktv-index.json` | `pendingLyrics` 清零；741 首里 727 首有歌词（14 首纯音乐除外）；补跑 `fetch_bpm.py` → 741/741 首都有官方 BPM |
| `changelog.html` | 新增 **v2.2 / 2026-12-13** 条目；v2.1 降级为普通条目 |

**流程**（以后再遇到新歌就这么做）：

```powershell
python docs\ktv-kit\scripts\build_all.py --site C:\huahua --ids 769,837,841   # 拉 jp-master 歌词
python docs\ktv-kit\scripts\retime_from_lrc.py --site C:\huahua --ids ...     # 用 game.lrc 校正时间轴
python docs\ktv-kit\scripts\rebuild_index.py --site C:\huahua                 # 重建索引（会自动数句数）
python docs\ktv-kit\scripts\fetch_bpm.py --site C:\huahua                     # 官方 BPM
```

- 769：VBS 四人 + 鏡音リン；841：WxS 四人 + KAITO；837：初音单人
- 769/841 上游还没给逐字轴（`words[]`），先用整句扫色；837 有逐字轴
- 注意：`build_all.py --ids` 仍会把索引改写成只含这几首，**紧接着必须跑 `rebuild_index.py`** 恢复全量

### 27. 无逐字轴的歌也渐进扫色 + 卡面跟随当前段（2026-12-13）

| 文件 | 改动 |
|---|---|
| `assets/js/ktv.js` | 新增 `hasSweepSource(ids)`（有 `words[]` 或句内有明确起止即可）与 `wordProgressAtOrLinear(line,t)`（无逐字轴时按句内时间线性推进）；`updateKaraokeSweep` 的入口判断从 `hasExactWordTiming` 改为 `hasSweepSource`，进度计算改用新函数；`v=48` → `v=49` |
| `ktv.html` | `ktv.js?v=48` → `v=49` |

**问题**：新曲 769 / 841 上游没给逐字轴（`words[]`），而扫色入口判死 `hasExactWordTiming` →
整句一上来就全亮，没有"渐进点亮"；另外卡面高亮依赖扫色进度，进度不推进时看起来像"整段都是全员"。

**现在**
- 没有逐字轴的歌：按 `(t - line.start) / (line.end - line.start)` 线性推进扫色，单行用 mask、多行用 clip-path（沿用原逻辑）
- 卡面继续按当前所在分段切换（合唱段全员亮、独唱段只亮一个人）

实测：841 第 0 句 mask 随播放 29% → 45% → 66%；769 第 0 句 clip-path 35.7% → 76.7% → 换行 20.3%；
841 的 106.5s（司独唱）只有司亮、114s（笑梦独唱）只有笑梦亮。

### 28. 暂停预览时的卡面高亮（2026-12-13）

| 文件 | 改动 |
|---|---|
| `assets/js/ktv.js` | `updateKaraokeSweep` 里的卡面切换：播放中仍按扫色进度切段；**暂停预览（整句一次显示完）时点亮这一句所有演唱者**；`v=49` → `v=50` |

**反馈**：《PERFECT GREEN。》第 6 句「今になって、色がついた」是 彰人 + 杏 两段，
暂停在这个位置时只有彰人亮、杏不亮，看起来像分词没生效。

**原因**：暂停状态下扫色不推进（这是设计），卡面停在 `setCurrent` 给的「第一段演唱者」；
而暂停预览会把整句一次性显示完 → 半句杏的颜色也亮着，但她的卡是暗的，观感很矛盾。

**现在**：播放中逐段切换（实测 62.5s 彰人 → 63.7s 杏，mask 10%→17%→47%→83% 正常推进）；
暂停预览时整句演唱者一起亮。

### 29. 圆盘导航：扇区靠拢圆盘 + 栏目间隔加大（2026-12-15）

业主在 git 上提交了新版 UI（`1f4a1a9` 工业制图风 + 圆盘栏目导航），拉取后发现导航扇区离圆盘太远、栏目之间间隔偏小。

| 文件 | 改动 |
|---|---|
| `assets/js/theme.js` | 扇区几何 `half=17, inner=508, outer=772, mid=640` → **`half=16, inner=386, outer=636, mid=511`**（更贴近刻度环）；桌面角度 `[-52,-90,-128,52,90,128]` → **`[-50,-90,-130,50,90,130]`**（40° 间隔，间隙 8°）；竖屏 `POLAR_ANGLES` → `[-37,0,37,-143,180,143]`；`--ax/--ay` 半径系数 0.64 → 0.511 |
| `assets/css/nav-dial.css` | 指针半径 `-0.487` → `-0.405`（跟着扇区内收） |
| 11 个 html | `theme.css / nav-dial.css / theme.js` 加 `?v=2` 防旧缓存 |

验证：1440×1000 / 1280×800 / 576×357 / 390×844 四档无溢出、无报错；点扇区跳转、键盘 ←→+Enter 正常。

### 30. 圆盘导航：扇区放大、间隙收窄（2026-12-15 第二轮）

业主反馈：上一版（第 29 节）扇区**太小、间隔太大**，要反过来——扇区更大、彼此靠得更近（即业主截图的样式）。

| 文件 | 改动 |
|---|---|
| `assets/js/theme.js` | `half=16, inner=386, outer=636, mid=511` → **`half=18.5, inner=360, outer=650, mid=505`**（扇区 37° 宽、更深、更靠内）；桌面角度保持 40° 间隔 → **间隙从 8° 收到 3°**；竖屏 `POLAR_ANGLES` → `[-42,0,42,-138,180,138]`（间隙 5°） |
| `assets/css/nav-dial.css` | 指针 `-0.405` → `-0.372`；扇区占位 `30%×22%` → `34%×26%`（手机 `37%×28%`）；图标/标题字号放大一档 |
| 11 个 html | 主题资源 `?v=2` → `?v=3` |

验证：1440×1000 / 1280×800 / 390×844 / 576×357 四档无越界、无溢出、0 报错；点扇区跳转正常（点「歌曲一览」→ songs.html）。

### 31. 圆盘导航：扇区紧贴、取消间隙（2026-12-15 第三轮）

业主反馈：不要间隙，扇区紧贴。

| 文件 | 改动 |
|---|---|
| `assets/js/theme.js` | `half=18.5` → **`20.0`**（扇区 40° 宽，与 40° 间隔完全贴合）；竖屏 `POLAR_ANGLES` → `[-40,0,40,-140,180,140]`（同样 40° 间隔贴紧） |
| 11 个 html | 主题资源 `?v=3` → `?v=4` |

效果：相邻扇区（首页/歌曲一览、歌曲一览/摸摸豪斯、更新日志/效果展示、效果展示/使用帮助）紧贴无缝；顶部与底部仍是圆盘的两个开口（各 60° 空档），保持转盘造型。
验证：1440×1000 / 1280×800 / 390×844 无越界、无溢出、0 报错。

### 32. YHMX 风格深化：动效层 + 排版阶梯（2026-12-15）

业主反馈上一版 UI（`1f4a1a9`）不够到位，要求对齐 <https://yhmx6.github.io/YHMX/> 的动效 / UI / 排版。
参考仓库已下载到 `C:\yhmx-ref\YHMX-main`（仅作参考，不属于本站）。

| 文件 | 改动 |
|---|---|
| `assets/css/theme-motion.css` | **新增**。动效原语：入场闸门 `.hh-gate`、错峰入场（覆盖 `.reveal`）、仪器循环（`hhSpin` / `hhScan` / `hhBeat` / `hhRuler`）、视差消费（`--mx/--my` → `translate`）、阅读进度 `.hh-progress`、主按钮扫光、`prefers-reduced-motion` + `html[data-motion=off]` 双降级 |
| `assets/js/motion.js` | **新增**。WAAPI 包装 `animate()`（登记在播动画，`pagehide` 时 `finish()`）、解析解弹簧 `Spring` + `runner()`、入场闸门、内容落位、标题擦出（IntersectionObserver）、`--d` 错峰、指针视差、阅读进度 |
| `assets/css/theme.css` | 追加「YHMX 深化层」：流体边距/字号 token（`--edge/--top/--bottom/--pad`、`--fs-*`）、标题负字距与 kicker 宽字距、等宽数字、网点单侧渐隐、切角语言（`--cut`）+ 内描边焦点、对版十字、更新日志阅读列、帮助页键值表、展示页折角标记 |
| 11 个 html | `theme.css?v=5` / `nav-dial.css?v=5` / `theme.js?v=5`；新增 `theme-motion.css?v=1` 与 `motion.js?v=1`（defer） |
| `changelog.html` | 新增 **v2.3 / 2026-12-15** 条目 |

**手法来源（YHMX）**：闸门 = `chapters.js` 的斜切 clip-path + 同角度色带；标题擦出 = `clipPath: inset(-6px 104% -6px 0) → inset(-6px -4% -6px 0)`；
弹簧 = `kinetics.js`；刻度尺/对版十字/切角 = `base.css` / `atlas.css` / `camera.css`；阅读列 = `log.css`。

**没移植的**（YHMX 独有、成本过高或与文档站形态冲突）：WebGL / Three.js 画布、`dist/paper.css` 版膜构建、
全屏不滚动的 `.screen` 架构、单页 hash 路由、WebAudio 音效、六向 3D 转盘。

**降级**：`prefers-reduced-motion: reduce` 或 `localStorage["hh-motion"]="off"` → `html[data-motion=off]`，所有 animation/transition 归零、闸门与进度条隐藏。

**验证**：7 个页面 0 报错 / 0 个 4xx；闸门出现后自动移除；圆盘导航、KTV 扫色、歌曲一览、指令复制均正常；
1440 / 390 宽度无横向溢出；深色主题正常；减少动态模式下进度条隐藏、`.reveal` 直接可见。

### 33. YHMX 风格深化 2：图纸背景 / 量角器 / 章节标尺 / 日志检索（2026-12-15 第二轮）

业主打开图片后对照 YHMX 截图提出继续优化。参考仓库仍在 `C:\yhmx-ref\YHMX-main`。

| 文件 | 改动 |
|---|---|
| `assets/css/theme.css` | 追加「YHMX 深化层 2」：`body{isolation:isolate}`、`.hh-backdrop`（网格 / 十字 / 四角裁切标记 / 等高线 / 巨型网点水印）、通透顶栏（滚动后才出毛发丝线）、`.hh-protract` 量角器、`.hh-dock` 章节标尺、`.hh-feedhead` 日志检索头 |
| `assets/js/motion.js` | 新增 `initBackdrop()`（按 `body.page-*` 注入对应水印字）、`initProtract()`（12 个角度读数）、`initDock()`（从 `main section[id]` 生成站点并做滚动高亮）、`initFeedHead()`（更新日志条数 + 实时筛选 + 空态） |
| 11 个 html | `theme.css?v=7`、`motion.js?v=2` |
| `changelog.html` | 新增 **v2.4 / 2026-12-15** 条目 |

**踩坑**：`.hh-bd__cross` 最初用两层 `linear-gradient` + `background-size:1px 13px` 平铺画十字，
结果每个 tile 只有 1px 宽、横向无缝重复 → **整层被涂成实色**（整页变灰）。改用 SVG data URI 平铺后正常。

**验证**：6 个页面 0 报错；背景层 / 水印 / 4 个角标 / 12 个角度读数 / 5 个章节站点 / 日志检索（筛 "741" → 2 条，筛不到 → 空态）均正常；
1440 与 390 宽度无横向溢出；深色主题正常。

### 34. 拉取「世界跳跳」更新 + 修复跳跳页圆盘映射（2026-12-22）

**操作**：服务器重启后，`git pull --ff-only` 拉取 7 个提交（`42f4033..1eb1d0f`，198 个文件）：
新增「世界跳跳（SEKAI Hop）」小游戏（`hop.html` + `sekai-hop/`，31 角色 / 6 组合，素材全部本地化），
`games.html` 新增卡片、`web.config` 增加 `.bin` / `.m4a` MIME。

| 文件 | 改动 |
|---|---|
| `assets/js/theme.js` | `PAGES` 增加 `hop.html`（03 / 世界跳跳 / HOP）；`currentPageId()` 映射 `hop: "games"`——修复跳跳页圆盘错误高亮「首页」的问题；`v=5` → `v=6` |
| 12 个 html | `theme.js?v=6` |
| `changelog.html` | v2.5 追加「圆盘导航识别世界跳跳页」一条 |
| `.gitignore` | 补回 `docs/.tmp*`（之前误提交过临时脚本） |

**服务状态**（重启后）：IIS 站点自动启动并正常；`ops/restart.ps1` 拉起 8082 五子棋 / 8083 斗地主 / 8084 成绩服务。
聊天代理 8081 由 `C:\huahua-chat\config.json` 驱动（`server/config.json` 不存在），本轮按业主要求**不启用**。

**验证**：8 个页面 0 报错 / 0 个 4xx；`hop.html` 圆盘高亮「摸摸豪斯」；`sekai-hop/` 资源（js/css/mp3/m4a/wav/bin/png/webp）全部 200；
`/api/scores?game=flap` 返回成绩；公网 `http://minoribot-qiz.art/hop.html` 正常。

### 35. 世界跳跳：移除仿制说明与周榜 UI（2026-12-22）

| 文件 | 改动 |
|---|---|
| `hop.html` | 删除底部 `.callout.callout--tips.hop__note` 说明块（仿制版本 / 素材版权那段） |
| `games.html` | 删除同内容的 `.callout--warn` 说明块 |
| `sekai-hop/index.html` | `<head>` 注入 `<style>#rank-panel,#res-note{display:none!important}</style>`：隐藏结果页的「本周排行榜」卡片与「成绩已保存在此设备；在哔哩哔哩 Toy 中可参与周榜」提示。**不删 DOM**——游戏 JS 会直接操作 `#rank-list` / `#rank-title` 等节点，删掉会报错 |

**说明**：周榜逻辑仍在 JS 里跑（在站内打开时 `unsupported`，本来也只会显示「在哔哩哔哩 Toy 中打开，即可查看周榜」），现在这部分 UI 不再展示；本地最高分与成绩卡功能不受影响。
验证：`hop.html`、`games.html`、`sekai-hop/index.html` 与 iframe 内均无报错；`#rank-panel` 与 `#res-note` 计算样式为 `display:none`；页面文案中已无「个人自用的仿制版本」。

### 36. 摸摸豪斯新游戏「猜推角」（endfield-ui 风格，2026-12-23）

业主指定：移植 <https://72bdp5wrmg-cmyk.github.io/prsk_character_random/oshi.html> 的「猜推角」玩法与算法到摸摸豪斯，
**去掉联机对战与排行榜**；UI 按 <https://github.com/hhikr/endfield-ui-skill> 重做。

**变体卡**：暖纸（amber / warm / standard / contours / standard / full）；主视觉：超大「猜推角」实心字标 + 空心 OSHI 字标 + 候选名单面板；页面类型：展示（开场）→ 阅读（答题、结果）。

| 文件 | 说明 |
|---|---|
| `oshi.html` | **新增**。独立 endfield-ui 页面（不加载站点 theme.css）：开场 / 答题 / 猜 / 结果 / 未猜中 五个屏 |
| `assets/css/oshi.css` | **新增**。页内布局与专用部件（模式块、选项、角色卡、回顾、候选按钮）；颜色/字体/基础部件全部来自 `endfield.css` 的 `--ef-*` |
| `assets/css/endfield.css` + `assets/css/contours/*` | 从 endfield-ui skill 复制的套件（`ef-` 前缀，无冲突） |
| `assets/fonts/Saira.ttf` + `Saira-OFL.txt` | 宽体可变字体（wdth 50–125 / wght 100–900，SIL OFL） |
| `assets/data/oshi.json` | 87.5 KB：56 角色、87 题（7 常规 + 80 想象题）、每题 56 人档位与「?」标记、全部中文翻译 |
| `assets/img/oshi/c00..c55.webp` | 56 个角色头像（从原作内嵌 base64 解出，约 481 KB） |
| `assets/js/oshi.js` | 引擎 + 界面：`scaleVec / truth / likelihood / posterior / entropy / infoGain / nextQuestion / decide` 与原作逐条对应；`LIM` 控制 26/56 模式；`decide(..., "fan")` 只用想象题；`THETA 0.95 / MINQ 5 / MAXQ 30 / DK_MULT 0.45 / MAX_WRONG 3 / NEAR 0.8` |
| `assets/img/oshi-cover.webp` | 760×428 封面（endfield 版式，含实乃里 / 遥 / 爱莉头像） |
| `games.html` | 新增「猜推角」卡片（7 款游戏，位于世界跳跳之后） |
| `assets/js/theme.js` | `PAGES` 加 `oshi.html`（03 / 猜推角 / OSHI）、映射 `oshi: "games"`、栏目副标 `03 / 07 款小游戏`；`v=6` → `v=7`（12 个 html） |
| `changelog.html` | 新增 **v2.6 / 2026-12-23** 条目 |

**与原作的差异（有意为之）**
- 删除：みんなで対戦（联机对战）、推しランキング（排行榜）、Firebase 在线人数 / 学习上传（`learn()` 整段不移植，也不发任何网络请求）、音效；
- 新增：中文界面（题目 / 选项 / 角色名全部翻译）、角色头像与结果卡、答题回顾、键盘 1–5 作答；
- 算法参数与数据表原样保留，未改权重。

**验证**：56 人模式全选「绝对是这样！」→ 第 7 题以 98% 猜中「初音ミク（无人世界）」并正确进入结果屏；
26 人模式全选「绝对不像！」→ 第 24 题给出猜测，连续 3 次「不是 TA」后进入未猜中屏（9 位候选，点选可揭晓）；
`games.html` 卡片与计数（7 款）正常，跳转正常；浅色 / 深色 / 390px 手机无横向溢出；全程 0 报错、无外部请求（只加载站内资源）。

### 37. 猜推角：大家的回答计数（学习）+ 开关 + 隐私说明（2026-12-23）

业主追加需求：把原作「答题结束后以计数形式上传答案，让模型越猜越准」也做出来，并要求页面有开关、另有隐私政策。

**数据流**：`oshi.html` 一局结束（猜中 `guessYes` 或未猜中后点选推角 `pickOshi`）→ `learnPaths(c, answers)` 生成
`c/<角色>/<题id>/<选项>` 列表（跳过「想不出来」与不适用的题）→ `POST http://<host>:8084/api/oshi/learn`。
页面打开时 `GET /api/oshi/learn` 取回聚合计数，**在下一局开局前** `learn(raw)` 混进 `LK`（与原作一致，避免游戏中换题）。

| 文件 | 改动 |
|---|---|
| `server/score_api.py` | 新增 `GET/POST /api/oshi/learn`：`oshi_learn.json` 存 `{c:{角色:{题id:{选项:次数}}}}`；校验 c 0–55 / a 0–4 / 87 个题 id 白名单 / 一局最多 40 条 / 单格上限 200000 / 每 IP 每分钟 8 次内存限流；**不存 IP**、只收 `paths` 字段；`CORS *` 沿用原实现 |
| `assets/js/oshi.js` | 移植 `lgamma / tableWrong / learnWeight / learn / learnPaths`（LEARN_K 20 / CAP 0.5 / PW 0.1）；`teach()` 上传并回显「已加入统计（N 条）/ 已关闭 / 没连上」；`initLearn()` 读开关（`localStorage["oshi_learn_off"]`）与聚合计数；`start()` 应用待处理计数；`S.gid/S.sent` 保证一局只传一次 |
| `oshi.html` | 开始页加「把这次的回答以计数形式用于改进题库」开关 + 「隐私说明 →」；开始页状态显示「已学 N 条 / 已关闭学习上传 / 暂无学习数据」；结果屏与未猜中屏加学习状态行；导语与页脚文案改为如实描述；`oshi.css?v=2`、`oshi.js?v=2` |
| `assets/css/oshi.css` | 新增 `.oshi-optin / .oshi-check / .oshi-learnmsg / .oshi-doc`（隐私阅读页版式） |
| `privacy.html` | **新增** endfield 阅读页：会收集什么 / 怎么用 / 怎么关闭 / 服务器与日志 / 联系 |
| `.gitignore` | 加 `server/oshi_learn.json`（运行期计数，不入库） |

**验证**
- 接口：GET 空表 → POST 3 条 → GET 回显 3；非法路径（c=999 / 未知题 id）返回 400。
- 前端：56 人模式全选「绝对是这样！」→ 第 13 题猜中 → 结果屏提示「已把这次回答以计数形式加入统计（13 条）」，服务端总数 3→16；26 人模式走到未猜中后点选推角 → 再 +19 条，总数 16→35。
- 关闭开关：状态变「已关闭学习上传」，结果屏提示「已关闭……没有发送」，无 POST、计数不变；刷新后开关保持关闭。
- 未开启阅读页：`privacy.html` 标题/正文正常，0 报错。
- 测试计数已清空（`oshi_learn.json` 重置为 `{"c":{}}`）。

### 38. 摸摸豪斯：新增「世界计划检定」外部小游戏（2026-12-26）

业主给了 <https://spica.wiki/proseka/kentei/#/>（SPICA 的プロセカ検定），要求「写进摸摸豪斯」。
该站 `frame-ancestors 'none'`，不能 iframe 内嵌，因此做成外部链接卡片（与《妖怪小巷的暑假》《世界计划试玩》一致，新标签页打开）。

| 文件 | 改动 |
|---|---|
| `assets/img/kentei-cover.webp` | 新增封面（取自目标站 `img/ogp.*.jpg`，1200×630 → 760×399 WebP） |
| `games.html` | `.game-grid` 在《世界计划试玩》之后新增卡片「世界计划检定」（30 题 / 26 角色 / 综合 400s、个人 300s）；计数 7 → **8 款游戏**；外部页面 callout 补上该站 |
| `assets/js/theme.js` | 圆盘栏目副标 `03 / 07 款小游戏` → `03 / 08 款小游戏`（缓存版本 12 个 html 已同为 `theme.js?v=7`，无需再升） |
| `changelog.html` | 新增 **v2.8 / 2026-12-26** 条目（合并服务端 v2.6 / v2.7 之后，作为最新一条） |

**验证**：`games.html` 卡片顺序正确、封面 760×399 加载正常、链接 `_blank` + `rel=noopener`；1440×950 与 390×844 无横向滚动；0 报错、0 失败请求。

### 39. 摸摸豪斯：新增「戳戳角色」小游戏（2026-12-26，远程提交补记）

远程两次提交（`3f12711` 新增、`8ec6fb6` 音效）加入的 4 列下落式点击小游戏，补一条维护记录。

| 文件 | 改动 |
|---|---|
| `tap.html` / `assets/css/tap.css` / `assets/js/tap.js` | 新增：4 列下落点击；26 位角色头像可选（默认花里实乃里）；限时 20s / 无尽 / 练习；实时 CPS、最高分与最佳 CPS 存本地；四键键位（默认 D F J K）可改；音效 4 档：合成音 / 角色语音（`sekai-hop/audio/chara/` 21 个 mp3）/ Wonderhoy（仅凤笑梦；外链 `wonderhoyemu.github.io/.../tap.mp3`，失败回退笑梦语音）/ 静音 |
| `assets/img/tap-cover.svg` | 新增封面 |
| `games.html` / `assets/js/theme.js` | 卡片加入（猜推角之后）；计数 8 → **9 款游戏**，`PAGES` 加 `tap.html`，`theme.js?v=8`（13 个 html） |
| `changelog.html` | v2.9 |

### 40. KTV 曲库更新到 jp-master 7.2.0.40 + 补齐 769 / 841 逐字轴 + 全库逐字轴体检（2026-12-29）

业主：之前 769《PERFECT GREEN。》、841《ダンサーインザバニー》没有 `words[]`，只能「句内均匀推进」；
现在歌曲和时间轴都有更新，去 update 一下，并检查所有歌曲的逐字轴是否对得上。

**流水线（依次执行）**

```powershell
python docs\ktv-kit\scripts\build_all.py --site C:\huahua            # 拉 3 首新歌（旧文件自动跳过）
python docs\ktv-kit\scripts\rebuild_index.py --site C:\huahua        # 索引 741 → 744 首（7.2.0.40）
python docs\ktv-kit\scripts\backfill_words.py --site C:\huahua       # 769/841 补 words（45 行）；473 行时间修复
python docs\ktv-kit\scripts\fetch_bpm.py --site C:\huahua            # 744/744 官方 BPM
python docs\ktv-kit\scripts\check_words.py --site C:\huahua          # 新增：逐字轴体检
python docs\ktv-kit\scripts\verify_data.py --site C:\huahua          # 全库自检（已修好 noLyrics 兼容）
```

**改了什么**

| 文件 | 改动 |
|---|---|
| `assets/data/ktv/{778,827,856}.json` | 新歌：778《キラー（REMIX）》48 行 / 827《まるで二重振り子のセカイ！》39 行 / 856《BOSS》19 行；三首上游自带完整 words（48/39/19） |
| `assets/data/ktv-index.json` | 741 → **744** 首（+3 新歌；388 / 709 限时下架移出索引，旧文件留盘）；`version` 7.2.0.11 → **7.2.0.40**；744 首全有 BPM |
| `assets/data/ktv/{769,841}.json` | 逐字轴补全（769 12/12 行、841 33/33 行，来自上游 `words[]`）；**行时间恢复为 jp-master**（原为 game.lrc，句末与逐字轴差最多 6s，会截断尾音）；恢复后 words 首尾与行首尾完全一致（dStart / dEnd = 0.00）；`timingSource: jp-master` |
| `assets/data/ktv/473.json` | backfill 自动修复 `game.lrc:line` 被平均切坏的行时间（恢复 jp-master） |
| `assets/data/ktv/245.json` | 仅第 8 行用字同步世界版（大胆不敵 → 大胆不適）；保留原 words（10 字逐字轴）/ ruby / romajiSource |
| `docs/ktv-kit/scripts/check_words.py` | **新增**全库逐字轴体检：结构（from/to、时间）、覆盖、首字与行起点偏差（ktv.js `hasExactWordTiming` 的 1.2s 门槛）、越界、倒退、零时长字；可 `--verbose` / `--json` |
| `docs/ktv-kit/scripts/verify_data.py` | 修好对 noLyrics 纯音乐（无文件）、限时下架旧文件（388/709）、`virtual_singer` vocalType 的兼容；音源与歌词 assetbundle 不同改为提示（110、578 已知） |

**为什么没有全量重跑 fetch_sekai_lyrics**：`--dry-run` 显示只有 5 首会「覆盖」（245/499/625/769/841）。
实跑后 769/841 的行数被换成 16/44 行且丢掉行时间与大部分 words（世界版断句不同）→ 已回退；499/625 只丢 `romajiSource`、无实质收益 → 已回退；
245 只保留那一处世界版用字修正。其余 399 首「已有分唱」不动。

**体检结果（check_words.py）**

- 索引 744 首：有词 730 首 / 纯音乐 14 首；磁盘另有 388、709 两个限时下架旧文件（不入索引）
- 行 **22568** ｜ 有 words **22096（97.9%）** ｜ 缺 words **472 行 / 135 首**
- 结构 / 时间硬错 **0**（from/to 越界、时间非数字、start>end、倒序 = 0）
- ⚠ 首字与行起点偏差 >1.2s（前端走「句内线性推进」而不是逐字）：**99 行 / 59 首**（多为历史 game.lrc 重排与逐字轴来源不同；例：41、84、148、186、387）
- ⚠ 首字早于句首 0.3s+：287 行 ｜ 末字晚于句末 0.5s+：714 行 ｜ 首字落在句末之后：15 行 ｜ 时间倒退：29 行 ｜ 零时长字：376 行
- 有演唱字没被 words 覆盖（标点不算）：442 行

**更新前 → 更新后**：曲库 741 → 744 首；有词曲目 727 → 730 首；无 words 的歌 2 首（769/841）→ **0 首**；
有 words 的行 21943 → **22096**（97.7% → 97.9%）。所有 songs 都有 words；472 行缺词 + 99 行偏差是历史遗留，未在本次强改（涉及逐首判断时间轴基准）。

**验证**：`verify_data.py` 通过（版本 7.2.0.40 / 744 首 / 26 角色 / 892 卡面 / 分唱 721 首有分唱）；`check_words.py` 硬错 0；
`769/841` 逐行 `words[0].start == line.start`、`words[-1].end == line.end`；新歌 778/827/856 行时间与 game.lrc 首行起点一致（11.486 / 11.199 / 22.197）。

**追加（2026-12-29 晚）：811《ヘレディティ》补上世界版分唱**

业主指出 811 没有「分词」。查：它 words[]（逐字轴）是有的（36/36 行、全部通过 1.2s 门限）；缺的是**分唱**——
36 行每行 5 人全唱，`performerSource: sekai-ensemble-fallback`，是 9 首「全员兜底」之一（其余 8 首确有真分唱，仅带 segFallback 标记）。

- 原因：`fetch_sekai_lyrics.py` 只认 exmeaning 的 `rendition.game.lines`；811 只有 `full`（63 行 / 598 字，包含 2 段本站 36 行版本没有的歌词），
  所以自动脚本判「无可用世界版分唱」。
- 处理：把 811 的 36 行与 exmeaning `sekai.full.lines` 做字符流 `SequenceMatcher` 对齐 → 35 行唯一精确映射，1 行（積み上げる/積み上がる）按相似度 0.89 映射；
  用 ex 对应行的 `segments.performerIds` 回填本站行。逐行 segments 的 text 用本站原文（多段行「今、」+「幕が上がりだす！」正好拼出原文）；ruby 兼容。
- 结果：36 行 → 26 行独唱 + 10 行合唱（含 1 行 2 段混排）；`performerSource: exmeaning-sekai`；`ktv-index.json` 去掉 811 的 `segFallback`；
  verify_data「全员兜底」9 → **8 首**、有分唱 721 → 722。`ktv.html?id=811` 实测歌词 5 种角色颜色（15/13/16/14/24）、徽章消失、0 报错。
- 只改了 `assets/data/ktv/811.json` + `ktv-index.json`（segFallback）；没有动 words[] / 行时间。


## 还没做的

- ~~`changelog.html` 没补条目~~ → 2026-12-04 已补 **v2.0**（见第 18 节）
- 全站顶栏导航尚未添加 KTV 入口（目前从 `songs.html` 可进 `ktv-list.html`，如需全站 11 页统一加导航待确认）。
