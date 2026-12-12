# 资源站清单（本项目实际用到的外部资源）

> 全部是公开只读接口，无需密钥。**注意：游戏素材（曲绘、音源、Live2D）版权归 SEGA / Colorful Palette，仅供个人非商业使用，不要二次分发。**

## 快速索引

| 用途 | 站点 | 类型 |
|---|---|---|
| 曲目/演唱/难度数据 | `sekai-world.github.io/sekai-master-db-diff` | JSON 静态文件 |
| 单位标签、最新版本号 | `jp-master.unipjsk.com` | JSON API |
| 曲绘 / 音源 / 谱面文件 | `assets-esa.unipjsk.com` | 静态资源 CDN |
| 谱面在线预览 | `chartview.unipjsk.com` | 网页（外链） |
| Live2D 模型与动作 | `storage.sekai.best` | S3 存储桶 |
| 资产浏览器 / Live2D 预览 | `pjsk.moe`（Moesekai） | 网页工具 |
| 备案查询 | `beian.miit.gov.cn`、`beian.mps.gov.cn` | 官方 |
| 聊天后端 | 本机 AstrBot `127.0.0.1:6185` | HTTP API |

---

## 1. 曲目主数据：sekai-master-db-diff

社区维护的游戏主数据镜像（GitHub Pages，无需鉴权）：

```
https://sekai-world.github.io/sekai-master-db-diff/musics.json              # 曲目（id、title、作曲、assetbundleName、releasedAt）
https://sekai-world.github.io/sekai-master-db-diff/musicVocals.json        # 演唱版本（musicVocalType: sekai / original_song / another_vocal；assetbundleName）
https://sekai-world.github.io/sekai-master-db-diff/musicDifficulties.json  # 难度（musicDifficulty、playLevel、totalNoteCount）
```

用途：生成 `assets/data/music.json`（`tools/fetch-music.mjs`）。

注意：
- 文件很大（musics 500 KB、difficulties 465 KB、vocals 1.1 MB），**只在本机拉取，不要放进前端请求**
- 没有 `unit` 字段，判断单位要用下面的 `musicTags`
- 没有歌词数据（`musicLyrics.json` 返回 404）

## 2. 单位标签：jp-master.unipjsk.com

```
https://jp-master.unipjsk.com/api/version                                  # → {"dataVersion":"7.1.0.103", ...}
https://jp-master.unipjsk.com/api/master/<dataVersion>/musicTags            # 每首曲的单位标签
```

`musicTag` 取值：`all` / `vocaloid` / `light_music_club` / `idol` / `street` / `school_refusal` / `theme_park` / `other`

**`idol` = MORE MORE JUMP!**，这是判断「是不是 MMJ 的歌」的唯一可靠依据。

同一个 master 下还有 `musics`、`musicVocals`、`musicDifficulties`、`musicAssetVariants`、`outsideCharacters` 等接口，结构比 diff 仓库更新。

注意：该服务返回 **brotli 压缩**，Python `urllib` 不自动解压（会拿到乱码），用 **Node 的 `fetch`**（自动解压）最省事。

## 3. 曲绘 / 音源 / 谱面：assets-esa.unipjsk.com

```
曲绘   /startapp/music/jacket/<assetbundleName>/<assetbundleName>.png
音源   /ondemand/music/long/<vocalAsset>/<vocalAsset>.mp3
谱面   /startapp/music/music_score/<id4>_01/<easy|normal|hard|expert|master>
```

- `<assetbundleName>` 形如 `jacket_s_797`
- `<vocalAsset>` 用**演唱版本**的 `assetbundleName`：MMJ 版是 `se_XXXX_01`（也见过无前缀的 `0057_01`），初音版是 `vs_XXXX_01`
- `<id4>` 是 4 位补零的曲目 ID（`797` → `0797`）
- 音源单曲约 3 MB，**前端直接外链播放，不下载进包**

示例（ラプラスショコラ，id 797）：
```
https://assets-esa.unipjsk.com/startapp/music/jacket/jacket_s_797/jacket_s_797.png
https://assets-esa.unipjsk.com/ondemand/music/long/se_0797_01/se_0797_01.mp3
https://assets-esa.unipjsk.com/startapp/music/music_score/0797_01/master
```

注意：批量下载会被限流（HTTP 429），要加 `User-Agent` 并退避重试（`tools/fetch_jackets.py` 里已实现 4 次重试）。

## 4. 谱面在线预览：chartview.unipjsk.com（外链，不嵌入）

```
https://chartview.unipjsk.com/musics        # 曲目选择页
https://chartview.unipjsk.com/preview?musicId=<id>&sus=<谱面URL>&bgm=<音源URL>&cover=<曲绘URL>&offset=9000&title=<曲名>&playLevel=<等级>&difficulty=<0-4>&mode=preview
```

- `difficulty`：0 EASY / 1 NORMAL / 2 HARD / 3 EXPERT / 4 MASTER
- **只传 `musicId` 打不开歌曲**，会停在「上传本地谱面」界面，必须带全参数
- 站点地址已放在页脚「相关链接：谱面预览 WebSekai」

## 5. Live2D：storage.sekai.best（S3）

兼容 S3 的存储，可匿名列目录：

```
https://storage.sekai.best/                                        # 列出所有 bucket
https://storage.sekai.best/sekai-live2d-assets?list-type=2&prefix=live2d/&delimiter=/
```

实乃里（编号 `05_minori`）的动作与表情：

```
live2d/motion/v2/main/05_minori/v2_05minori_motion_base/motion/*.motion3.json      # 283 个动作
live2d/motion/v2/main/05_minori/v2_05minori_motion_base/facial/*.motion3.json      # 89 个表情
live2d/model_list.json                                                             # 模型索引
```

文件直链：`https://storage.sekai.best/sekai-live2d-assets/<key>`

注意：
- 文件名是 `w-<风格><编号>-<动作>.motion3.json`，如 `w-normal03-pose`、`w-cute13-angry`
- 风格：normal / cute / cool / happy / adult / animal / special
- 本项目只保留了 7 个动作 + 3 个表情（见 `assets/live2d/minori/`），其余已清理

## 6. 其他参考站点

| 站点 | 用途 |
|---|---|
| `https://pjsk.moe/zh-cn/asset-viewer/` | Moesekai 资产浏览器（找 Live2D、谱面、曲绘） |
| `https://pjsk.moe/zh-cn/live2d/` | Live2D 在线预览 |
| `https://ayakashi.pjsk.moe/` | 官方网页小游戏《妖怪小巷的暑假》——站内「摸摸豪斯」收录为外链 |
| `https://www.bilibili.com/toy/wonderhoy-flap/index.html` | B 站小游戏《空中飞姆》（曾参考，未收录） |
| `https://hanazar-games.github.io/Doudizhu-webgame/` | 斗地主界面参考（布局、牌桌、计时） |
| `https://docs.ena.niigo.chat/` | 文档站设计参考 |
| `https://pjsekai.sega.jp/` `https://pjsk.nvsgames.cn/` | 日服 / 国服官网（页脚外链） |
| `https://neo.haruki.seiunx.com/bot-help/` `https://sakura-bot.cn/` | 同类 Bot 文档（页脚外链） |

## 7. 本站自有服务（非外网）

| 服务 | 地址 | 说明 |
|---|---|---|
| 站点 | `http://minoribot-qiz.art/` | IIS，`C:\huahua` |
| 聊天代理 | `http://<域名>:8081/api/chat` | 转发 AstrBot，过滤 think 段 |
| 五子棋 | `ws://<域名>:8082` | 房间对战 |
| 斗地主 | `ws://<域名>:8083` | 三人局 |
| 成绩榜 | `http://<域名>:8084/api/scores` | `GET ?game=flap`、`POST {game,name,score}` |
| AstrBot | `http://127.0.0.1:6185` | 仅本机，WebUI + `/api/v1/chat` |

## 8. 抓取示例

**Node（推荐，自动处理 brotli）**
```js
const data = await (await fetch("https://jp-master.unipjsk.com/api/version")).json();
```

**Python（需要自己处理压缩）**
```python
import urllib.request
req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
body = urllib.request.urlopen(req, timeout=40).read()   # sekai-world / assets-esa 可直接用
```

**PowerShell**
```powershell
Invoke-RestMethod https://sekai-world.github.io/sekai-master-db-diff/musicDifficulties.json
```

## 9. 一键更新（本项目已封装）

```
双击 update-music.cmd            # 拉数据 + 补曲绘 + 打包
```

对应脚本：`tools/fetch-music.mjs`（数据）、`tools/fetch_jackets.py`（曲绘）、`deploy/pack.ps1`（打包）。
