# 花花Bot · KTV 全曲库交付说明与后续加歌/维护手册

> 交付日期：2026-12-04（合并 `hh-20261204b` 738 曲全曲库 + 双层动漫描边最终版）  
> 当前曲库状态：**744 首官方全曲库对齐 unipjsk（jp-master 7.2.0.40）**（含 730 首有歌词 KTV 曲 + 14 首无词纯音乐标 `noLyrics`；744/744 首有官方 BPM；逐字轴体检见 `docs/ktv-kit/scripts/check_words.py`：22096 / 22568 行有 `words[]`，所有有词曲目都有逐字轴；全曲列表已合并进 `songs.html`，`ktv-list.html` 自动跳转不 404）

---

## 一、交付包里有什么 & 怎么部署到线上服务器

本次交付准备了两个压缩包，按你的使用场景二选一即可：

| 压缩包 | 里面装了什么 | 适用场景 |
|---|---|---|
| **`huahua-site.zip`** | 扁平站点根目录（全部 `.html`、`web.config`、`assets/`、`server/`），**已刻意排除** `ops/`、`docs/`、`server/config.json`、`server/scores.json` | **日常线上热更新（最推荐）**：直接交给服务器现有的 `C:\huahua\ops\update.cmd`，**绝不会覆盖**线上的 AstrBot 密钥 `config.json` 和玩家排行榜 `scores.json` |
| **`huahua-handover-ktv-20261204.zip`** | 完整交接快照（站点文件 + 升级版 `ops/restart.ps1` + 全套 `docs/ktv-kit/scripts/` 数据/AI 对齐脚本 + 文档），同样不含 `server/config.json` | **归档 / 后续加歌 / 移交下一位开发者**：解压到你自己的电脑跑加歌脚本，或把里面的 `ops\restart.ps1` 单独拷到服务器 `C:\huahua\ops\` |

### 线上更新步骤（`C:\huahua`）

1. **备份现有文件（推荐）**：把 `C:\huahua\server\config.json` 和 `C:\huahua\server\scores.json` 另存一份到别处以防万一。
2. **更新站点文件**：
   - 把 **`huahua-site.zip`** 放到 `C:\huahua\ops\`（或桌面 / `C:\huahua\`）。
   - 双击 `C:\huahua\ops\update.cmd`（纯静态 + `web.config` 更新，无需重启后端服务）。
   - 本次顺手修好了 `web.config` 隐藏 `/server/` 目录的高危漏洞（IIS 下访问 `/server/scores.json` 或 `/server/config.json` 会直接返回 404）。
3. **可选更新运维脚本**：
   - 如果之前遇到过“重启服务后同一个端口残留两个 Python 进程”，把完整包里的 `ops\restart.ps1` 覆盖到 `C:\huahua\ops\restart.ps1`（已升级为 `taskkill /T /F` 杀整棵进程树，保留 UTF-8 BOM 编码）。
4. **验收**：
   - 打开 `http://minoribot-qiz.art/ktv-list.html`（726 首全曲点歌台）
   - 打开 `http://minoribot-qiz.art/ktv.html?id=550`（`shake it!`），按 **`Ctrl + F5`** 强刷
   - 确认 `http://minoribot-qiz.art/server/scores.json` 返回 **404**（安全规则已生效）

---

## 二、本次 KTV 模块新增与升级清单

1. **全新全曲点歌台（`ktv-list.html` + `assets/js/ktv-list.js`）**：
   - 覆盖全站 726 首有歌词曲目，支持曲名/作曲/编号搜索（按 `/` 聚焦）、7 团体筛选、世界版/VS 版筛选、排序、随机点歌、48 首分批懒加载。
   - `songs.html` 顶部已增加「KTV 全曲点歌台」直达按钮。
2. **KTV 播放页全面重绘与交互升级（`ktv.html` / `assets/css/ktv.css?v=31` / `assets/js/ktv.js?v=33`）**：
   - 紧凑顶栏 + 面包屑 + 动态版本/团体/`BPM`/兜底徽章 + 上一首/下一首 + 右侧「快速换歌」抽屉。
   - 角色卡非演唱态改为**彩色暗淡微柔焦景深**（去掉黑白滤镜）；右上角独立「换卡」按钮，点击卡面本体触发**全网页范围角色应援色荧光打 call 特效**。
   - **鼠标悬停卡面区自动锁布局**：悬停换卡时仅切换清晰/亮暗与发光边框，卡宽零位移，鼠标移开后再平滑跟进。
   - 暂停时单击歌词仅定位预览不起播，双击直接起播；播放时点击跳转续播。
   - **官方 BPM 同步 4 拍起唱倒数圆点**：严格遵循植树问题节拍（提前 1 拍 4 颗全亮准备 → 4 拍依次爆闪熄灭 → 末灯灭后等满 1 拍正好开唱），且采用透明占位 0px 不抖动。
   - **零延迟丝滑逐字扫色引擎**：内置连唱延音桥接 + `±160ms` 零相位对称高斯缓冲核 + 亚帧平滑时钟 + `35ms` 音频管线前瞻 + 居中 6% 液态羽化前沿。
   - 兼容全部 26 位官方角色与 GUMI / 重音テト / Nenerobo 等 23 位客串演唱者；未改动 `assets/css/main.css`。
3. **安全与运维修复**：
   - `web.config` 补充 `<hiddenSegments><add segment="server" /></hiddenSegments>`，封堵公网下载 `/server/` 目录。
   - `ops/restart.ps1` 修复 PyManager 子进程残留问题（UTF-8 with BOM）。

---

## 三、以后出新歌怎么更新？（完整流水线）

> ⚠️ **注意**：以下所有脚本都在你**本地电脑**（或有 Python 的维护机器）上对着解压出来的站点目录跑，**不要在 IIS 线上运行目录边服务边折腾**。跑完校验通过后，把更新后的 `assets/data/ktv/` 和 `assets/data/ktv-index.json` 打包覆盖到服务器即可。

### 前置依赖（只需装一次）

1. **基础数据脚本依赖**（拉曲库、世界版分词、LRC、BPM）：
   ```powershell
   pip install brotli pillow
   ```
2. **AI 音节级逐字对齐依赖**（仅当新歌上游没有 `words[]` 时才需要）：
   - 安装 **ffmpeg** 并确保命令行能直接运行 `ffmpeg -version`（Windows 可用 `winget install Gyan.FFmpeg`）。
   - 安装 Python 依赖：
     ```powershell
     # 有 NVIDIA 独显（推荐，单曲约 0.7 秒）：
     pip install numpy transformers safetensors
     pip install torch --index-url https://download.pytorch.org/whl/cu126

     # 没有独显也可以用 CPU 跑（单曲约 6~15 秒，给几首新歌补轴完全够用）：
     pip install numpy transformers safetensors torch
     ```

---

### 新歌入库 6 步标准流程（支持断点续传 / 指定单曲）

假设你的站点目录在 `D:\huahua`（下面命令请把 `--site` 路径替换成你的实际目录）：

#### 第 1 步：拉取新增曲目歌词并按官方 master 重建 738+ 索引
```powershell
python docs\ktv-kit\scripts\build_all.py --site D:\huahua
python docs\ktv-kit\scripts\rebuild_index.py --site D:\huahua
```
- `build_all.py` 已存在的 `assets/data/ktv/<id>.json` 会自动跳过，只抓新歌；
- `rebuild_index.py` 以官方 `musicTags − limitedTimeMusics` 重建权威索引 `ktv-index.json`（含多团体 `tags[]`、`difficulties[]`、`chartBgm`、`noLyrics` 纯音乐标记，保证分团计数与 unipjsk 完全一致）。

#### 第 2 步：覆盖官方「世界版（SEKAI）」逐句分唱标注
```powershell
python docs\ktv-kit\scripts\fetch_sekai_lyrics.py --site D:\huahua
```
- 从 `translation.exmeaning.com` 拉取最新世界版分唱（新版脚本已修复，会保留已有 `words[]` 不再误删）。
- 如果只加了一首新歌（比如编号 `835`），建议加 `--ids 835` 更快。

#### 第 3 步：用游戏版 `game.lrc` 校正句级时间轴
```powershell
python docs\ktv-kit\scripts\retime_from_lrc.py --site D:\huahua --ids 835
```
- 仅对新加曲目跑即可（全量也可，已处理过的注意核对）。如果某首歌因为文本差异太大对齐异常，可用 `rebuild_from_lrc.py --site D:\huahua --id 835`。

#### 第 4 步：从上游回填原版逐字时间轴 `words[]`
```powershell
python docs\ktv-kit\scripts\backfill_words.py --site D:\huahua --ids 835
```
- Project SEKAI 约 **84%** 的歌在上游 `jp-master` 自带官方/社区逐字坐标 `words[]`，这一步能直接免费拿回，不需要跑 AI 模型。

#### 第 5 步：拉取官方谱面 BPM（用于同步 4 拍倒数圆点速度）
```powershell
python docs\ktv-kit\scripts\fetch_bpm.py --site D:\huahua
```
- 从 `assets-esa.unipjsk.com` 拉取每首歌的 Easy 谱面（仅 ~1.5KB）提取 `#BPM01:`，自动增量跳过已有 `bpm` 的老歌，几秒就能跑完。

#### 第 6 步：给上游缺 `words[]` 的新歌跑 AI 强制对齐（关键！）
```powershell
# 自动扫描全库，只处理缺少 words[] 的曲目（已有 words[] 的会自动跳过）：
python docs\ktv-kit\scripts\align_words_gpu.py --site D:\huahua

# 或者只对指定新歌编号运行（强制重算可加 --force）：
python docs\ktv-kit\scripts\align_words_gpu.py --site D:\huahua --ids 835
```

##### 关于这个 AI 模型你需要知道的事：
1. **用的是什么模型？**
   - Meta 开源的 **`MahmoudAshraf/mms-300m-1130-forced-aligner`**（基于 Wav2Vec2 / MMS-300M 的 CTC 声学强制对齐器，权重约 **1.26 GB**，支持 1130 种语言含日/英）。
   - 它**不是**靠语音识别瞎猜歌词，而是拿歌曲 MP3 + 我们已有的精准歌词文本/注音/句级窗口 `[start, end]`，用 Viterbi 动态规划在时间轴上算出每个字/注音组/英文词的准确起止秒数（实测对比官方逐字轴中位误差仅 **48~73ms**）。
2. **首次运行会自动下载模型（已内置国内镜像）**：
   - 脚本首次运行时会自动尝试从 `https://hf-mirror.com` 流式下载全部 6 个模型文件到 `%USERPROFILE%\.cache\mms-300m-1130-forced-aligner\`（失败会自动回退官方源 `huggingface.co`），下载一次后永久本地复用。
   - 如果公司/服务器网络连镜像也受限，可以手动从 `https://hf-mirror.com/MahmoudAshraf/mms-300m-1130-forced-aligner/tree/main` 下载这 6 个文件：`config.json`、`preprocessor_config.json`、`tokenizer_config.json`、`special_tokens_map.json`、`vocab.json`、`model.safetensors`，放进上述目录即可离线运行（或通过 `--model-dir <路径>` 指定目录）。
3. **没有独显能跑吗？**
   - **可以**。脚本自动检测 CUDA：有 NVIDIA 独显走 FP16 GPU 加速（~0.7 秒/首，约占 1.5GB 显存）；没独显自动降级 CPU（~6–15 秒/首），平时每次更新也就 1–5 首新歌，CPU 几十秒就跑完了。
4. **如果暂时不想装 PyTorch / 不跑第 6 步会坏吗？**
   - **完全不会坏！** 前端 `ktv.js` 会自动检测每行有没有 `words[]`：没有 `words[]` 的歌会自动退化为“整句清晰高亮（不启用逐字扫色）”，所有播放、分唱变色、卡面联动、4 拍倒数依然 100% 正常工作。
5. **内置异常清洗（重复喊词断层 / 句尾越界）**：
   - 新跑完对齐时会自动执行 `sanitize_line_words()`，修正 CTC 在重鼓点重复喊词（如 `yeah yeah yeah yeah`）上偶发的双峰断层和句尾越界。
   - 若只想单独重跑清洗（不需要加载 PyTorch 模型，0.3 秒跑完）：
     ```powershell
     python docs\ktv-kit\scripts\align_words_gpu.py --site D:\huahua --sanitize-only
     ```

#### 第 7 步：全库完整性自检
```powershell
python docs\ktv-kit\scripts\verify_data.py --site D:\huahua
```
确认输出无报错、曲目数与角色/卡面一致后，再打成 `huahua-site.zip`（**切记排除 `server/config.json`、`server/scores.json`、`ops/`、`docs/`**）上传到服务器更新即可。

---

## 四、可选：补充新卡面 / 新角色头像

如果游戏后续出了新卡面想扩充卡面池（每角色默认 12 张）：
```powershell
python docs\ktv-kit\scripts\fetch_cards.py --site D:\huahua --per-char 12
```
26 位官方角色的圆形头像（`assets/img/avatars/*.png`）已全部生成完毕，通常无需重跑。

---

## 五、常见问题排查

| 现象 | 原因与处理 |
|---|---|
| 更新完页面样式/交互没变化 | 浏览器强缓存旧文件：按 `Ctrl + F5`；若你自己改过 `ktv.css` 或 `ktv.js`，记得同步递增 `ktv.html` / `ktv-list.html` 里的 `?v=` 版本号 |
| 某首歌扫色明显偏快或偏慢 | 先确认是不是 `game.lrc` 句级时间轴偏移（跑 `retime_from_lrc.py --ids <id>` 或 `rebuild_from_lrc.py --id <id>`），再跑 `align_words_gpu.py --ids <id> --force` 重算该曲逐字轴 |
| 某首歌某一句没有逐字扫色 | 打开 `assets/data/ktv/<id>.json` 检查该行是否缺 `words[]`，或是否为同时间合并行（`<0.15s` 同时开唱的双行按设计整句高亮） |
| 倒数圆点没出现 | 只在前奏或间隔 `>= max(2.2s, 4.2 拍)` 的间奏才出现；紧邻的上下句之间刻意不出倒数圆点 |
| 跑 `align_words_gpu.py` 提示找不到 `ffmpeg` | 安装 ffmpeg 并把包含 `ffmpeg.exe` 的 `bin` 目录加入系统 `PATH`，重开终端即可 |
| 跑脚本报错 `No module named 'brotli'` | 执行 `pip install brotli` |
| 改 `.ps1` 脚本后 PowerShell 报语法错 | `.ps1` 必须保存为 **UTF-8 with BOM**，`.cmd` 必须为纯 ASCII，`.html/.css/.js/.json` 必须为 **UTF-8 无 BOM** |
