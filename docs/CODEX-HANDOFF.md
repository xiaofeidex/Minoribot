# Codex 后端 & KTV 数据管线分工任务书

> 分工说明：**前端页面与交互视觉优化已全部完成并自测通过**，你（Codex）负责 **KTV 全曲库静态数据管线（约 720 首）** 以及（若委托方需要）**站点后端/运维隐患修复**。
> 为避免文件冲突，请严格按下方文件边界执行。

---

## 一、文件边界（防止互踩）

### 前端已交付（请勿修改或覆盖）
- `ktv.html` — 重构后的 KTV 播放页（含快速换歌抽屉、上一首/下一首、动态版本/团体徽章、拖动进度条、音量、演唱者高亮筛选）
- `ktv-list.html` — 新建的 KTV 全曲点歌台（支持 700+ 首分批渲染、搜索、排序、随机点歌、**自动识别 `unit` 与 `vocalType` 开启筛选栏**）
- `assets/css/ktv.css` — 重构样式（`?v=25`，仅作用于 `.page-ktv` / `.page-ktv-list`）
- `assets/js/ktv.js` — 播放与渲染逻辑（`?v=25`）
- `assets/js/ktv-list.js` — 点歌台逻辑（`?v=1`）
- `songs.html` — 已增加「KTV 全曲点歌台」入口按钮

### 你的负责范围（Codex）
- `docs/ktv-kit/scripts/*` — 数据抓取、分词覆盖、LRC 对齐/重建脚本
- `assets/data/ktv/<id>.json` — 全曲库单首歌词数据（目前已有 MMJ 94 首，需补齐剩下 ~630 首）
- `assets/data/ktv-index.json` — 全曲库索引文件（前端所有列表、切歌、计数、筛选均直接读它）
- （可选核验）`assets/data/ktv-cards.json`（已有 26 角色 / 306 张）、`assets/img/avatars/*.png`（26 个已齐）
- （可选站点后端/运维）`ops/restart.ps1`、`web.config`（不碰 `server/config.json`）

---

## 二、前后端数据接口契约（前端已按此写好，落盘即生效）

### 1. `assets/data/ktv-index.json`

```jsonc
{
  "generatedAt": "2026-12-04T12:00:00+08:00",
  "version": "7.1.0.103",
  "count": 720,
  "songs": [
    {
      "id": 550,
      "title": "shake it!",
      "composer": "emon(Tes.)",
      "jacket": "https://assets-esa.unipjsk.com/startapp/music/jacket/jacket_s_550/jacket_s_550.png",
      "audio": "https://assets-esa.unipjsk.com/ondemand/music/long/se_0550_01/se_0550_01.mp3",
      "vocalType": "sekai",       // "sekai" | "original_song" | "another_vocal"
      "unit": "idol",             // 【推荐新增】来自 jp-master musicTags，前端会自动解锁 6 团筛选栏！
      "introSkip": 7.56,          // min(max(0, firstLineStart - 1.5), 8.0)
      "lines": 37,                // lines[] 长度
      "segFallback": false        // 可省略；仅上游无世界版逐句分词、走全员兜底时标 true
    }
  ]
}
```

#### 强烈推荐在 `build_all.py` 里顺手补充 `"unit"` 字段
从 `https://jp-master.unipjsk.com/api/master/<version>/musicTags` 拉取每首歌的单位标签（过滤掉 `"all"`，优先取具体团体标签）：
- `idol` → MORE MORE JUMP!
- `light_music_club` → Leo/need
- `street` → Vivid BAD SQUAD
- `theme_park` → Wonderlands×Showtime
- `school_refusal` → 25時、ナイトコードで。
- `vocaloid` → VIRTUAL SINGER
- `other` → 其他

> **前端向下兼容**：只要索引里有 `>= 2` 种 `unit`，`ktv-list.html` 会自动显示带团体应援色圆点的 6 团筛选栏，卡片和播放页头部也会自动显示团体徽章；如果没有 `unit` 也不会报错。同理，只要有 `>= 2` 种 `vocalType`（如同时有 `sekai` 和 `original_song`），前端会自动显示「版本筛选」下拉框并在播放页动态切换 `セカイver.` / `VS ver.` 徽章。

### 2. `assets/data/ktv/<musicId>.json`
沿用 `docs/ktv-kit/docs/data-format.md` 既有格式（`musicId`, `duration`, `vocalId`, `performers[]`, `lines[]`，每行含 `start`, `end`, `text`, `translation`, `segments[]`, `ruby[]`, `romaji`），注意：
- 无 `lines`（老格式空数组）的曲目从索引排除，不要写入 `ktv-index.json`
- 音频 URL 必须通过 `musicVocals` 反查 `assetbundleName`，**不要**按 ID 硬拼 `se_XXXX_01`
- 所有 JSON 文件保存为 **UTF-8（无 BOM）**

---

## 三、KTV 全曲库执行步骤（在仓库根目录运行）

1. **装 brotli（强烈推荐，否则 PowerShell 兜底极慢）**：
   ```powershell
   pip install brotli
   ```
2. **先改 `docs/ktv-kit/scripts/build_all.py` 补上 `musicTags` → `unit` 字段（可选但强烈推荐）**，然后先试跑 5 首确认无误，再全量跑：
   ```powershell
   python docs\ktv-kit\scripts\build_all.py --site . --limit 5
   python docs\ktv-kit\scripts\build_all.py --site .
   ```
   > 断点续传：已有 94 首不会重下；全量约 720 首视网络需 15~40 分钟。
3. **用 `translation.exmeaning.com` 的世界版（SEKAI）逐句分词覆盖**：
   ```powershell
   python docs\ktv-kit\scripts\fetch_sekai_lyrics.py --site .
   ```
   - 仅当歌曲确实有 `sekai` 演唱版时覆盖；纯 VS 曲目（没有世界版）请确保不要误把 `vocalType` 或 `performers` 改坏。
   - 若 `fetch_sekai_lyrics.py` 处理完某首歌后去除了兜底，注意最后重建索引时不要残留 `"segFallback": true`。
4. **用 `sekai-lyrics` 官方 `game.lrc` 校正时间轴**：
   ```powershell
   python docs\ktv-kit\scripts\retime_from_lrc.py --site .
   ```
   - 统计被跳过（文本差异过大/缺 LRC）的曲目清单；对明显错位/同时间闪句的曲目用 `rebuild_from_lrc.py --site . --id <id>` 或 `fix_by_index.py --site . --id <id>` 修复。
5. **最后务必重跑索引（更新 `introSkip`、`count`、`segFallback`、`unit`）**：
   ```powershell
   python docs\ktv-kit\scripts\build_all.py --site . --index-only
   ```

---

## 四、Codex 自测验收清单

跑完后请用脚本验证并输出统计报告：
- [ ] `ktv-index.json` 的 `count === songs.length`，且每个 `song.id` 对应的 `assets/data/ktv/<id>.json` 都存在且可正常解析
- [ ] `assets/data/ktv/` 下没有孤立/损坏 JSON（没有空 `lines` 的文件进了索引）
- [ ] 检查是否有 `audio` 或 `jacket` 为空的曲目并列出数量/ID
- [ ] 统计：总收录数、分团数量（如加了 `unit`）、世界版 vs VS 版数量、精确分词 vs `segFallback` 兜底数量、LRC 时间轴对齐成功率
- [ ] 抽查至少 5 首非 MMJ 新歌（覆盖不同团体与 1 首纯 VS 曲）的 `performers`、`segments`、`start/end`、`audio` URL（HEAD 200）

---

## 五、可选顺手修的后端 / 运维隐患（见 `HANDOVER.md` 第 7 节）

若委托方同时让你处理站点后端与部署安全，按优先级：
1. **`web.config` 屏蔽 `/server/` 目录**：加 `<security><requestFiltering><hiddenSegments><add segment="server" /></hiddenSegments></requestFiltering></security>`，避免 `server/scores.json`（含玩家 IP）和未来恢复的 `server/config.json`（含 AstrBot API Key）被公网直接下载。
2. **修复 `ops/restart.ps1` 孤儿进程问题**：将停止逻辑改为按命令行匹配杀整棵进程树（`taskkill /T /F`），解决 PyManager 启动器导致 8082/8083 双进程抢端口的问题；注意 `.ps1` 必须存为 **UTF-8 with BOM**，`.cmd` 必须存为 **纯 ASCII**。
3. **安全红线**：绝不提交/打包 `server/config.json`，不把音频/曲绘/卡面下载进站点目录，不新增歌词下载或对外歌词 API。
