# 花花Bot · 站点源码

《世界计划 缤纷舞台！ feat. 初音未来》里 **MORE MORE JUMP!** 花里实乃里主题的粉丝站：
群 Bot 文档 + 全曲库 KTV 歌词 + 自制小游戏。线上：<http://minoribot-qiz.art/>

> 非商业粉丝作品，与 SEGA / Colorful Palette 无关。曲绘、卡面、音源、Live2D 素材版权归官方所有，本站仅做展示。

## 目录

```
index.html / help.html / display.html / games.html   首页、帮助、展示、小游戏入口
songs.html            歌曲一览（741 首全曲库，点曲绘进 KTV）
ktv.html              KTV 歌词页（?id=<musicId>）
ktv-list.html         旧点歌台地址 → 跳转 songs.html
gomoku.html           五子棋（单人 + 联机 + Live2D）
doudizhu.html         斗地主（联机 + 人机）
flap.html             实乃里会飞
changelog.html        更新日志
assets/css/ktv.css    KTV + 歌曲一览样式（.page-ktv / .page-songs）
assets/js/ktv.js      KTV 播放、逐句高亮、角色分色、卡面倒影
assets/js/ktv-list.js 歌曲一览：搜索 / 团体筛选 / 难度标签 / 谱面跳转
assets/data/ktv/      726 首歌词 JSON（逐句分词 + 时间轴）
assets/data/ktv-index.json  741 首索引（标签 / 难度 / 音源 / 曲绘）
assets/data/ktv-cards.json  卡面池（26 角色 / 892 张，四星全收）
server/               4 个 Python 服务（标准库，无第三方依赖）
  chat_proxy.py 8081   聊天代理      gomoku_ws.py 8082   五子棋联机
  doudizhu_ws.py 8083  斗地主联机    score_api.py 8084   排行榜
ops/                  update / restart 脚本（.ps1 需 UTF-8 BOM）
docs/                 交接与维护文档（见 docs/HAND-EDITS.md、docs/KTV-MAINTENANCE.md）
```

## 本地预览

```powershell
python -m http.server 8000
# http://127.0.0.1:8000/
```

线上是 IIS（站点 `huahua`，物理路径 `C:\huahua`），直接把仓库内容放进去即可。

## KTV 数据怎么来的

| 数据 | 来源 |
|---|---|
| 曲目 / 标签 / 难度 / 音源 | `jp-master.unipjsk.com` master 表 |
| 逐句分词、翻译、注音 | `translation.exmeaning.com`（moesekai 背后的接口） |
| 歌词时间轴 | `sekai-lyrics` 仓库的 `game.lrc` |
| 曲绘 / 音源 / 卡面 | `assets-esa.unipjsk.com` |

维护脚本都在 `docs/ktv-kit/scripts/`，加新歌流程见 `docs/KTV-MAINTENANCE.md`。

## 注意

- **不要提交** `server/config.json`（含 AstrBot API Key）和 `server/scores.json`（含玩家 IP），已在 `.gitignore` 排除
- 改 css/js 后记得同步 html 里的 `?v=` 版本号
- `.ps1` 存 UTF-8 with BOM，`.cmd` 存纯 ASCII
