# 花花Bot 站点 · 交接说明（给服务器上的 DSH）

> 把下面整段内容作为第一条消息发给服务端的 DSH 即可。

---

你是这台服务器上的维护 agent，接手一个已经上线并运行中的粉丝站点：**花花Bot**（《世界计划 缤纷舞台》MORE MORE JUMP! 里「花里实乃里」主题的群 Bot 文档站 + 小游戏站）。

请先读懂这份交接说明，再动手改任何东西。改之前先备份、改完自测、再替换线上文件。

## 1. 站点与目录

- 线上域名：`http://minoribot-qiz.art/`（主域名与 www 都要能访问）
- 公网 IP：`119.29.177.75`，IIS 站点名 `huahua`，站点物理路径 `C:\huahua`，端口 80
- 备案号：`粤ICP备2026181258号-1`（页脚已挂，链接到 beian.miit.gov.cn）
  - 备案地广东按规范应挂「主体备案号」（即去掉 `-1` 的部分），若被抽查指出可改
  - 公安联网备案尚未办理，办下来后填到页脚（`tools/build.mjs` 的 `ICP_LICENSE.police` / `policeCode`）

### 服务器上有的东西

```
C:\huahua\                  ← 线上站点（IIS 指向这里）
├─ index.html help.html display.html songs.html
├─ games.html gomoku.html flap.html doudizhu.html changelog.html
├─ assets\
│  ├─ img\                  封面、曲绘 jackets\（94 张）、小人图等
│  ├─ css\main.css          唯一样式表（单文件，~4000 行）
│  ├─ js\                   各页面脚本
│  ├─ audio\                站内主题曲 angel-clover.mp3（6 MB）
│  ├─ vendor\               pixi.js / cubism core / live2d display
│  ├─ live2d\minori\        实乃里 Live2D 模型 + motions\ + faces\
│  └─ data\music.json       94 首 MMJ 曲目数据（曲绘、难度、谱面链接、音频地址）
├─ server\                  后端服务（Python 标准库，无第三方依赖）
└─ ops\                     运维脚本（update / restart，不进网站压缩包）
```

### 是否需要源码

`C:\huahua` 里是**构建产物**，可以直接改 HTML/CSS/JS 做小修。但有两个前提：

1. **`changelog.html` 等 9 个页面是由 `tools/build.mjs` 生成的**，直接改产物会被下次打包覆盖；
2. 真正要改结构（加页面、改导航）需要完整源码工程。

如果这台机器上有源码（目录名通常是 `花花网站`，含 `src\`、`tools\`、`deploy\`），优先改源码再构建；如果没有，**只改产物也可以**，但要在 `C:\huahua\ops` 里留一份「手改记录」，避免下次覆盖丢失。请先用文件系统确认有没有源码，再决定路线，并向用户确认。

## 2. 技术栈

- 纯静态站：HTML + CSS + 原生 JS，**无框架、无构建依赖**（除 Node 用于生成）
- 页面由 `tools/build.mjs` 从 `src/*.html` 片段 + 共享布局（页头、页脚、音乐播放器、聊天窗、SVG 图标）生成
- 静态资源引用带版本号：`assets/css/main.css?v=<mtime>`，改完文件重新 build 即自动换 URL，避免缓存
- 后端全是 Python 标准库：WebSocket 服务手写 RFC6455，HTTP 服务用 `http.server`

## 3. 页面与功能

| 页面 | 内容 |
|---|---|
| `index.html` | 首页：Banner、功能卡片、角色介绍、音乐播放器 |
| `help.html` | Bot 使用帮助（指令、抓包、常见问题） |
| `display.html` | 效果展示 |
| `songs.html` | **歌曲一览**：94 首 MMJ 曲目，搜索/难度筛选/排序，点曲绘播放，点「试玩 EXPERT」跳谱面站 |
| `games.html` | **摸摸豪斯**（小游戏合集首页）：五子棋 / 实乃里会飞 / 斗地主 / 妖怪小巷 / 世界计划试玩 |
| `gomoku.html` | 五子棋：单人（三档 AI，配实乃里 Live2D + 7 个互动按钮）与「和朋友联机」两种模式 |
| `flap.html` | 实乃里会飞（flappy 类），右侧有音效/音乐开关、上传成绩、排行榜 |
| `doudizhu.html` | 斗地主：三人联机 + 人机对战，服务端发牌、20 秒回合计时、居中结算 |
| `changelog.html` | 更新日志（按版本倒序，最新在 `tl-item--current`） |

导航栏：首页 / 使用帮助 / 效果展示 / 歌曲一览 / 摸摸豪斯 / 更新日志。
页脚：站内导航、Bot 文档外链、相关链接（日服官网、国服官网、Haruki、谱面预览 WebSekai）、版权行、备案号（左对齐）。

## 4. 服务端进程（4 个，都是独立 python 进程）

| 服务 | 端口 | 启动命令（工作目录 `C:\huahua\server`） | 作用 |
|---|---|---|---|
| 聊天代理 | 8081 | `python chat_proxy.py` | 转发到 AstrBot `POST /api/v1/chat`，过滤思考内容 |
| 五子棋联机 | 8082 | `python gomoku_ws.py --port 8082` | 房间号对战，服务端判胜 |
| 斗地主联机 | 8083 | `python doudizhu_ws.py --port 8083` | 三人局、牌型判定、AI 机器人、回合计时 |
| 成绩服务 | 8084 | `python score_api.py --port 8084` | 排行榜存取（`server\scores.json`） |

- 防火墙需放行 TCP `8082 8083 8084`（8081 内部使用）
- 前端连的是 `ws://<当前域名>:8082|8083` 与 `http://<当前域名>:8084`
- **`server\config.json` 存 AstrBot 的 API Key，不在压缩包里**，更新脚本会备份并还原它；绝不能提交或打进包

## 5. 外部数据源（都是公开只读接口）

| 用途 | 地址 |
|---|---|
| 曲目主数据 | `https://sekai-world.github.io/sekai-master-db-diff/{musics,musicVocals,musicDifficulties}.json` |
| 单位标签 | `https://jp-master.unipjsk.com/api/master/<版本>/musicTags`（`idol` = MMJ） |
| 曲绘 / 音源 | `https://assets-esa.unipjsk.com/startapp/music/jacket/...`、`.../ondemand/music/long/<资源名>/<资源名>.mp3` |
| 谱面预览 | `https://chartview.unipjsk.com/preview?musicId=...`（需带 sus/bgm/cover 参数） |
| Live2D 资源 | `https://storage.sekai.best/sekai-live2d-assets/live2d/motion/v2/main/05_minori/...` |

判断「是不是 MMJ 的歌」必须用**单位标签 `idol`**，不要按演唱者猜（曾因此误收愚人节版本、漏收翻唱）。

## 6. 关键约定（必须遵守）

1. **`.ps1` 必须存成 UTF-8 with BOM**，否则 PowerShell 5.1 按 GBK 读会直接语法报错
2. **`.cmd` 必须存成纯 ASCII**（中文交给 ps1 输出），cmd 按 GBK 解析 UTF-8 会乱码崩掉
3. **IIS 必须配好 MIME**，否则 404.3：`.moc3 → application/octet-stream`、`.webp → image/webp`
4. 更新包**不含** `server\config.json` 与 `ops\`
5. 页面文案改动要同步更新 `changelog.html`（按版本号，最新在最上面）
6. 静态资源不要手写死缓存：都走 `?v=` 版本参数

## 7. 已知坑（踩过的）

- **端口 8095 在本机被系统保留**，测试请用 8000+（如 8101/8103）
- Chrome 有时只监听 IPv6 调试端口，探测要同时试 `127.0.0.1` 与 `[::1]`
- 无头 Chrome 截图/驱动需要 `--headless=new --remote-allow-origins=*`，并清理残留进程与 profile 目录
- `Start-Process` 加 `-RedirectStandardOutput` 会让父进程等待子进程释放句柄，**重启服务不要重定向输出**
- Live2D 模型是官方提取素材（常服），**没有 motion 文件时不要硬掰手臂**；现有 7 个动作 + 3 个表情
- 斗地主「选牌抖动」曾因每次重渲染整手牌导致，已改为只切换 class；修改时别回退
- 排行榜按**名字唯一**（忽略大小写）：同名不同 IP 会被拒绝，老数据无 IP 时首次上传即认领

## 8. 常用任务手册

### 改文案 / 改配色
1. 有源码：改 `src/*.html` 或 `assets/css/main.css` → `node tools/build.mjs` → `deploy\pack.ps1`
2. 只有产物：直接改 `C:\huahua\*.html` / `assets\css\main.css`，改完 `Ctrl+F5` 验证；记下改了哪几处

### 曲库更新（出新曲）
```
双击 C:\huahua\...\update-music.cmd    ← 在源码机器上
```
或手动：`node tools/fetch-music.mjs` → `python tools/fetch_jackets.py` → `node tools/build.mjs`

### 打包与部署
```
deploy\pack.ps1  →  产出 deploy\huahua-site.zip（9 个 html + assets + server）
```
服务器侧一键：
```
C:\huahua\ops\update.cmd          只覆盖文件
C:\huahua\ops\update.cmd restart  覆盖 + 重启服务
C:\huahua\ops\restart.cmd         只重启服务
```

### 重启服务（不用脚本时）
```powershell
Get-Process python | Stop-Process -Force
cd C:\huahua\server
cmd /c start "" python chat_proxy.py
cmd /c start "" python gomoku_ws.py --port 8082
cmd /c start "" python doudizhu_ws.py --port 8083
cmd /c start "" python score_api.py --port 8084
```
注意 PowerShell 里 `start` 是 `Start-Process` 别名，不认 `--port`，要么用 `cmd /c start`，要么 `Start-Process python -ArgumentList 'x.py','--port','8082'`。

### 自测
| 脚本 | 验证内容 |
|---|---|
| `server\selftest.py` | 聊天代理 20 项（含 CORS、SSE 合并、限流） |
| `server\test_doudizhu.py` | 牌型 + 房间流程 |
| `server\test_bots.py` / `test_rematch.py` | 机器人整局 / 再来一局 |
| `server\test_gomoku_ws.py` | 五子棋房间与判胜 |
| `tools\test-online-*.mjs`、`test-flap*.mjs`、`test-doudizhu-e2e.mjs` | 浏览器端到端 |

### 排行榜维护
```powershell
# 查看
Invoke-RestMethod http://127.0.0.1:8084/api/scores?game=flap
# 备份/清理：直接改 C:\huahua\server\scores.json（UTF-8），服务每次请求都重读，不用重启
```

## 9. 内容与合规

- 本站是**非商业粉丝作品**，页脚已声明与 SEGA / Colorful Palette 无关
- 曲绘、音源、Live2D 均来自游戏官方资源，仅个人非公开使用；**不要把素材二次分发或用于商业用途**
- 备案号必须是**静态文字**（不能用图片/JS 注入），且主域名与 www 都可访问
- 不要移除或隐藏页脚备案号

## 10. 接手后先做这几件事

1. 列出 `C:\huahua` 与 `server` 的实际内容，确认哪些服务在跑：`netstat -ano | findstr "8081 8082 8083 8084"`
2. 打开站点首页、`songs.html`、`doudizhu.html`，确认无报错（F12 Console）
3. 确认 `server\config.json` 存在（聊天功能依赖），**不要把它复制出去**
4. 读一遍 `changelog.html`，了解最近改动
5. 有任何不确定的改动先备份：`Copy-Item C:\huahua\index.html C:\huahua\index.html.bak`

## 11. 风格要求

- 中文交流；回答简洁、给可执行命令
- 改完必须自测（打开页面或跑对应测试脚本），不要只说"改好了"
- 不要擅自重构目录结构、不要动 `ops` 与 `server\config.json`
- 涉及删除/覆盖线上文件，先备份并说明影响范围

---

**如果这份说明里某处和服务器实际情况不一致，以实际情况为准，并告诉用户哪里需要更正。**
