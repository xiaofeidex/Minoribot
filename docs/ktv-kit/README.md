# 花花Bot · KTV 歌词栏 —— 全曲库落地任务书

> 给接手的 agent：这是一个**已经在线上跑通的单曲版功能**，现在要把它铺到《世界计划》**全部有歌词的歌曲**上。
> 本文档包含：现状、数据结构、脚本、必须遵守的渲染规则、验收标准、以及我们踩过的坑。
> 请先通读，再动手。**不要重新设计 UI**，照着 reference/ 里的实现扩展即可。

---

## 1. 目标

在站点 `C:\huahua`（纯静态，IIS，无构建系统）里，把 KTV 歌词页从「MMJ 的 94 首」扩展到「全站全部有歌词的歌曲（约 720 首）」：

- 一个歌曲列表页，能搜曲名 / 作曲，点进去就是 KTV 页
- KTV 页：卡面随演唱者变大变小、逐行歌词、按分词上角色色、双行交替、注音 / 译文 / 罗马音开关
- 所有数据静态化（不依赖任何后端服务），音频、曲绘、卡面全部外链官方 CDN

**非目标**：不要做后端、不要引入框架、不要改成 SPA、不要动现有 9 个页面（除非加一个入口链接，见第 7 步）。

---

## 2. 你会拿到什么

```
ktv-kit/
├─ README.md                      ← 本文件（任务书）
├─ reference/                     ← 已跑通的单曲版，直接可复用
│  ├─ ktv.html                    ← 页面（复用站点页头/页脚/播放器/聊天窗）
│  ├─ ktv.css                     ← 只作用于 .page-ktv
│  ├─ ktv.js                      ← 全部逻辑（约 550 行，注释齐全）
│  └─ data/
│     ├─ 550.json                 ← 单首歌的歌词数据（看格式）
│     ├─ ktv-cards.json           ← 卡面池样例（5 个角色 × 10 张）
│     └─ avatars/                 ← 5 个圆形头像样例
├─ scripts/
│  ├─ build_all.py                ← 抓全部歌词 + 生成索引（主脚本）
│  ├─ fetch_cards.py              ← 生成全角色卡面池
│  └─ crop_avatars.py             ← 裁 26 个角色头像
├─ data/
│  └─ colors.json                 ← 26 个角色的中文名 / slug / 官方形象色
└─ docs/
   ├─ data-format.md              ← 歌词 JSON 字段逐个说明
   └─ gotchas.md                  ← 踩坑记录（brotli / CORS / 括号分词 / 空格 / 长前奏）
```

---

## 3. 现状：reference 里跑通的是什么

已经上线：`http://minoribot-qiz.art/ktv.html?id=550`。
目前站点已铺好 **MORE MORE JUMP! 的 94 首**（`assets/data/ktv/` 94 个 json + `ktv-index.json` 94 条），
`songs.html` 点曲绘即进入对应歌曲。**本次任务就是把剩下的约 630 首补齐**，并把歌曲列表页做出来。

实现要点（照抄即可）：

| 文件 | 职责 |
|---|---|
| `ktv.html` | 页面骨架，复用站点 header/footer/播放器/聊天窗，主体是 `.ktv` 卡片 |
| `ktv.css` | 全部样式，只作用于 `.page-ktv`，**不改 main.css** |
| `ktv.js` | 拉数据、渲染、播放、高亮、卡面、双行字幕 |

页面读取的数据（相对站点根）：

```
assets/data/ktv-index.json     全部歌曲索引（本任务新产出）
assets/data/ktv/<id>.json      单首歌词（本任务新产出）
assets/data/ktv-cards.json     卡面池（本任务新产出）
assets/data/ktv-colors.json    26 角色配色（本任务新产出，已在 data/colors.json 准备好）
assets/img/avatars/<slug>.png  26 个圆形头像（本任务新产出）
```

`ktv.js` 已经写成「**找不到 index 就退回 music.json**」的兼容模式，所以你现在直接跑脚本铺数据，页面就会自动切到全曲库模式，不用改 JS 逻辑。

---

## 4. 环境与约定

- 站点是**纯静态**：`C:\huahua` 由 IIS 直接托管，没有 Node / 没有构建
- 静态资源带版本参数：改完 JS/CSS 记得把 `ktv.html` 里的 `?v=` 改一下（否则浏览器缓存旧文件）
- 文件编码：`.html/.js/.css/.json` 一律 **UTF-8（无 BOM）**
- IIS 没有配 MIME 的扩展名会 404，`.json` 是内置的，没问题
- **不要**把 `server\` 下的东西暴露到网站（那是另一个待修的隐患，不在本任务范围）

---

## 5. 数据源（3 个，都是公开只读）

| 用途 | 地址 |
|---|---|
| 版本号 | `https://jp-master.unipjsk.com/api/version` → `{"dataVersion":"7.1.0.103"}` |
| master 表 | `https://jp-master.unipjsk.com/api/master/<版本>/{musics,musicVocals,musicDifficulties}` |
| 歌词索引 | `https://jp-master.unipjsk.com/lyrics/version.json` → `{"v":1,"songs":{"550":"676b237f87d39307", ...}}` |
| 单首歌词 | `https://jp-master.unipjsk.com/lyrics/<id>.<hash>.json` |
| 卡面 / 曲绘 / 音源 | `https://assets-esa.unipjsk.com/...` |
| 头像素材（SD 立绘） | `https://storage.sekai.best/sekai-jp-assets/character/character_sd_l/chr_sp_<角色id>.webp` |

### 必须知道的三个坑

1. **jp-master 强制 brotli**：即使请求头写 `Accept-Encoding: gzip`，它照样返回 `Content-Encoding: br`。Python 标准库解不了。
   - 首选：`pip install brotli`
   - `scripts/build_all.py` 已内置兜底：Windows 上没装 brotli 时自动用 PowerShell 的 `.NET HttpClient`（它会自动解压），只是慢一点
2. **歌词接口没有 CORS**：浏览器从我们域名 `fetch` 会被拦（实测无 `Access-Control-Allow-Origin`）。
   - 所以歌词必须**落到站内**（本方案），不能用前端直接拉
   - 卡面/审计图片不受影响（`<img>` 不需要 CORS）
3. **音频要靠 `musicVocals` 反查**：歌词 JSON 里的 `vocalId`（如 2070）→ `musicVocals[id].assetbundleName`（如 `se_0550_01`）→
   `https://assets-esa.unipjsk.com/ondemand/music/long/<assetbundleName>/<assetbundleName>.mp3`
   不要按歌名猜 `se_xxxx_01`，有些歌只有 `vs_`（虚拟歌手版）或编号规则不同。

---

## 6. 歌词数据格式（`assets/data/ktv/<id>.json`）

```jsonc
{
  "musicId": 550,
  "duration": 140.08,
  "vocalId": 2070,
  "performers": [
    { "performerId": "歌唱者-05", "name": "花里みのり", "characterId": 5 }
  ],
  "lines": [
    {
      "start": 9.062, "end": 13.832,
      "text": "寂しくて切ない一人の夜には",
      "translation": "寂寞难耐 独自一人的夜晚",
      "segments": [
        { "text": "寂しくて切ない一人の夜には", "performerIds": ["歌唱者-22"] }
      ],
      "ruby":   [ { "from": 0, "to": 1, "reading": "さみ" } ],
      "romaji": "samishikute setsunai hitori no yoru ni wa"
    }
  ]
}
```

关键点（`docs/data-format.md` 有更细的说明）：

- `segments[].performerIds` 是**数组**：多个人同唱一段时会有 2~5 个 id
- `ruby[].from/to` 是 **左闭右开** 的字符下标（`{from:0,to:1}` = 第 0 个字）
- 一行里 `segments` 多段 = 换人唱（一人一段）；一段里多人 = 齐唱
- 有些歌的歌词 JSON **没有 `lines` 字段**（老格式，只有 `lrc` / `wordLines`），直接跳过，`build_all.py` 会自动排除

---

## 7. 任务清单

### 步骤 1 · 铺数据（预计 20~40 分钟，取决于网络）

```powershell
# 先验证 5 首
python scripts\build_all.py --site C:\huahua --limit 5

# 没问题就全量（700+ 首）
python scripts\build_all.py --site C:\huahua
```

产物：`assets/data/ktv/<id>.json`、`assets/data/ktv-index.json`。
脚本**断点续传**：已存在的歌词文件会跳过，中断了直接重跑。

> **版本选择（重要）**：`build_all.py` 会把所有歌统一到**世界版（sekai）**。
> 歌词接口给的不一定是世界版（可能是 `vs_` 虚拟歌手版、`an_` 另一版、`af_` 愚人节版），
> 脚本会按 `musicVocals` 里 `musicVocalType == "sekai"` 的那条重定向：
> 音频换成 sekai 的 `assetbundleName`；若原歌词不是 sekai 版，就把 `performers` 换成
> 该世界版的全部角色，并在索引里打 `"segFallback": true`（这些歌的**逐句分词无法还原**，
> 公开数据里没有，pjsk.moe 也只有歌词文本没有分词）。
> 这类歌每一行都会显示全员，竖向渐变就是全员应援色；要精确分词只能人工标注。

### 步骤 1a · 重建索引（曲目清单以官方 master 为准）

```
python scripts\rebuild_index.py --site C:\huahua
```

- 曲目清单 = `musicTags` 打过标签的曲目 − `limitedTimeMusics`（限时下架）
- `unit` 用官方 `musicTag`，一首歌可能有多个标签（各团翻唱版本），前端按标签归属筛选
- 纯音乐（`instrumental`）也入库，标 `noLyrics`，列表显示「纯音乐」
- 同时写入 `difficulties[]`（谱面难度与物量）和 `chartBgm`（谱面试听音源）

### 步骤 1b · 用「世界版分词」覆盖（重要）

```
python scripts\fetch_sekai_lyrics.py --site C:\huahua --dry-run   # 先看哪些歌有
python scripts\fetch_sekai_lyrics.py --site C:\huahua             # 全量覆盖
```

数据源是 pjsk.moe（Moesekai）背后的接口：

```
https://translation.exmeaning.com/files/translation/lyrics/music_<id>.json
```

它的 `renditions[]` **按演唱版本分开**，`kind == "sekai"` 的那份带逐句 `performerIds`，
这正是「谁唱哪句」的权威来源（开源歌词库 sekai-lyrics 只给一个版本，常常是 VS 版）。

规则：
- 只替换 `performers / segments / ruby / translation`，**时间轴沿用原文件**（同一首曲子）
- 行按文本对齐，对不上按顺序；万一时间倒退会稳定排序兜底
- 世界版没有演唱者标注或压根没有世界版渲染的（目前 797 ラプラスショコラ），跳过并保留兜底

实测：94 首里 **86 首**能拿到世界版分词；**797 一首**没有，仍用「世界版全员」兜底
（索引里带 `"segFallback": true`）。

### 步骤 1c · 用游戏版 LRC 校正时间轴

```
python scripts\retime_from_lrc.py --site C:\huahua --ids 361   # 单首
python scripts\retime_from_lrc.py --site C:\huahua            # 全量
```

游戏内歌词时间轴在仓库里：`lyrics/<id4>/game.lrc`（读 `game.lrc`，优先走 jsDelivr，
GitHub API 有 60 次/小时的频率限制）。

**为什么需要**：游戏常把两句放进同一行，例如

```
[01:30.718]空っぽが埋まらないこと全部ばれてたらどうしよう
```

按句拆开后两行起始只差几十毫秒，前一句会一闪而过。

**做法**：把两边歌词各自拼成「字符流」，用 LRC 的时间点在字符流里的位置做插值，
再换算到我们每一行的起止字符上 —— 断句位置不同也能对齐，一行 LRC 覆盖两句时按字数自动切分。
实测 94 首里 80 首能对齐重排，其余 14 首（LRC 缺失或文本差异过大）保持原样。

### 步骤 1d · 文本对不齐时直接按 LRC 重建

```
python scripts\rebuild_from_lrc.py --site C:\huahua --id 405
```

有些歌我们手上的歌词是**另一版转录**（错字、断句都不同，甚至多/少几句），
时间轴怎么都对不上。这类歌直接用 LRC 的文本和时间轴重建，
分词/翻译/注音按文本相似度（>=0.75）从旧数据继承，找不到就记为该曲全员。

另外 `ktv.js` 里有个兜底：**同一时刻开始的多句会在字幕里合并成一行显示**（用空格隔开），
所以即使数据里两句时间相同，也不会出现「一句被另一句顶掉、看起来少了歌词」。

### 步骤 1e · 预读行的显示窗口（别提前太早）

`groupAt()` 里有两个约束，都是踩过坑加的：

1. **只在下一句开始前 2.5 秒内**才显示灰色预读行。否则长间奏里会提前挂着一句很远的话，
   看起来像「多了一句」（例：あなたしか見えないの 1:13 处，下一句在 1:20 却被提前显示）
2. 下一句文字和当前句**完全一样**（副歌重复）时不预读，否则看起来像重复了一行

### 步骤 2 · 卡面池

```
python scripts\fetch_4star_cards.py --site C:\huahua --dry-run   # 先看要补多少
python scripts\fetch_4star_cards.py --site C:\huahua             # 补全每个角色的四星卡
```

拉 `sekai-master-db-diff/cards.json` → 筛 `rarity_4` → HEAD 校验 `member_cutout/<asset>/normal.png` →
与现有池合并去重。实测 26 角色共 771 张四星，池内可收 764 张（7 张 CDN 还没上架 cutout）。
旧的 `fetch_cards.py` 是「每角色固定 N 张」的抽样版，现在用四星全量版覆盖它。

```powershell
python scripts\fetch_cards.py --site C:\huahua --per-char 12
```

产物：`assets/data/ktv-cards.json`，形如 `{"minori":[{"id":123,"asset":"res005_no003"}...], ...}`。
脚本会逐个 HEAD 验证 `member_cutout/<asset>/normal.png` 是否存在，只保留 200 的。

### 步骤 3 · 头像

```powershell
pip install pillow
python scripts\crop_avatars.py --site C:\huahua
```

产物：`assets/img/avatars/<slug>.png`，26 张 96×96 圆形头像（约 400 KB 总计）。

### 步骤 4 · 配色

把 `data/colors.json` 复制到 `C:\huahua\assets\data\ktv-colors.json`。

26 个角色的官方形象色都在里面。**注意**：MMJ 四个颜色在不同资料站有 1~2 的差别
（线上旧版用的是 `#ffcdac/#99cdff/#ffaacc/#99eecc`，本文件用的是 `#ffccaa/#99ccff/#ffaacc/#99eecc`），
视觉上无差别，二选一即可，但要全站统一。

### 步骤 5 · 加歌曲列表页

现在 KTV 页靠 `?id=` 打开单曲，需要一个列表让用户选歌。建议新建 `ktv-list.html`（或把列表做进 `ktv.html` 首屏）：

- 读 `assets/data/ktv-index.json`（约 700 条，压缩后 ~60 KB）
- 卡片：曲绘（`song.jacket`，外链）+ 曲名 + 作曲 + 分段数
- 工具栏：搜索框（曲名 / 作曲，忽略大小写）、按 id 排序（默认）或按曲名
- 点击 → `ktv.html?id=<id>`
- 详情页加「返回列表」与「上一首 / 下一首」按钮（用索引顺序）

### 步骤 6 · 加导航入口（可选但要告知用户）

站点导航是 9 个页面里各写一份的（没有构建），新增入口需要同时改 9 个 html 的 `<nav>` 和页脚。
若不想动，也可以只在 `songs.html` 里加一个按钮「KTV 模式」。

### 步骤 7 · 自测（见第 9 节）后上线

---

## 8. 渲染规则（**必须与 reference 一致**）

这些细节都是调过的，改动会破坏观感：

1. **多段上色**：一个 `line` 里 `segments` 有几段就上几种颜色，按 `performerIds[0]` 取角色
2. **多人同句分色**：一个 segment 有多个 `performerIds` 时
   - 有空格（英文）→ 按词切，按演唱者顺序分配（4 人 4 个 yeah → 4 种颜色；2 人 4 个 yeah → 2+2）
   - 没空格（日文）→ **单字分色**，每个字 / 每个注音组轮流取演唱者颜色（与官方 MV 字幕一致）
3. **括号不拆**：`(oh yeah)` 必须整段一色，否则会出现 `(oh` 粉、`yeah)` 桃
4. **注音用 `<ruby>`**：按 `ruby[].from/to`（左闭右开）切片，`to` 不能当长度用
5. **双行交替**：偶数句在上、贴左；奇数句在下、贴右；另一行永远显示**下一句**的灰色预读文本
6. **两行容器**：`display:flex; align-items:center`，**内部必须再包一层 `<span>`**——
   否则每个分词 span 会各自成行（这个 bug 修过一次，别再踩）
7. **颜色（整句上下渐变）**：多人同句时，整行文字按**演唱者出场顺序**取应援色，做一条 180° 的竖向渐变
   （2 人 = 上橙下蓝；3 人 = 上中下三等分；N 人 = N 等分，交界各留 1.2% 柔化）。
   实现：`renderOverlay()` 里算 `--lg`，加 `.is-linegrad`，CSS 用 `background-image: var(--lg)` +
   `background-clip: text`，并让行内所有子元素 `color/-webkit-text-fill-color: transparent`。
   **必须 `text-shadow: none`**，否则继承来的白色描影会把渐变冲淡成一片浅色。
   单人句仍是实色（`--co`，压暗 8%）；下方列表小字用实色 `--ct`（压暗 26%）按分词上色，不做渐变
8. **卡面动效**：`flex-grow` 从 1 → 2.1（0.55s `cubic-bezier(.33,1,.68,1)`），
   正在唱的那块加 `inset 3px` 角色色描边；其余 `grayscale(1) opacity .42`
9. **前奏跳过**：`introSkip` 来自索引，规则是 `min(首句 start - 1.5, 8)` 秒；
   加载后、播放前、拖进度条三处都要兜（见 reference 的 `loadedmetadata` / `play` / `seekTo`）
10. **间奏**：当前句超过 `line.end + 0.4` 就清空当前行，但**下一句照常显示**
11. **最后一句之后**：两行都空
12. **滚动**：切句时把当前行滚到列表容器中间（用 `getBoundingClientRect` 差值算，
    **不要**用 `offsetTop`，那个参照系是错的）

---

## 9. 验收清单

跑完必须逐条自测（用无头浏览器或人肉点）：

- [ ] `assets/data/ktv-index.json` 里 `count` 与 `assets/data/ktv/` 下文件数一致
- [ ] 随机抽 5 首打开 `ktv.html?id=<id>`：标题、曲绘、音频、歌词都对
- [ ] 抽一首「多人同句」的歌（如 550 的 `yeah yeah yeah yeah`）：一行内 4 种颜色，**没有换行**
- [ ] 抽一首有注音的歌：`<rt>` 在汉字正上方，位置正确
- [ ] 双行交替：连续看 3 句，高亮在上下两行之间来回跳
- [ ] 前奏：进度条一开始就在 `introSkip` 秒；拖到 0 秒会被顶回去
- [ ] 卡面：正在唱的角色变宽变彩色，其余变窄变灰；点卡面能换一张
- [ ] 手机 390px 宽：不横向溢出、字号可读
- [ ] 控制台无红色报错、无 404
- [ ] 断网（或 block assets-esa）时：页面不白屏，歌词仍在，图片留空

---

## 10. 合规提醒

- 歌词是版权内容：本方案**把歌词落到站内**，是权衡后的结果（接口不给 CORS）。
  站点已有「非商业粉丝作品」声明，但**不要再对外提供歌词下载**，也不要做成 API 对外。
- 曲绘、卡面、音源全部外链官方 CDN，**不要下载进站内**、不要二次分发。
- 头像（`assets/img/avatars/`）是从游戏立绘裁的，仅站内小尺寸展示用。

---

## 11. 交付回去前

1. 把改动的文件清单写清楚（新增哪些、改过哪些）
2. 截图：桌面 KTV 页、手机 KTV 页、列表页
3. 跑一遍第 9 节的自测，把结果贴出来
4. 告知：`tools\build.mjs` 不存在（本机没有源码），所以这些改动都是**直接改产物**，
   以后如果拿到源码工程，需要把这些文件同步回 `src/` 和 `assets/`
