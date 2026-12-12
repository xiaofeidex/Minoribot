# 接手自检记录（2026-12-03）

按 `HANDOFF-DSH.md` 第 10 节五项自检的实测结果。**本次未修改任何线上文件**，只在 `docs\` 下写这份记录与三张截图。

## 一、目录与服务

| 项目 | 实测 |
|---|---|
| 站点目录 | `C:\huahua`，10 个 html + `assets\` + `server\` + `ops\` + `docs\` |
| 源码工程 | **不存在**（无 `src\` `tools\` `deploy\`，PATH 里也没有 node）→ 只能走「改产物」路线 |
| IIS | 站点 `huahua`，PhysicalPath `C:\huahua`，绑定 `*:80`（无 host 头，主域与 www 命中） |
| DNS | `minoribot-qiz.art` / `www.minoribot-qiz.art` 均 → `119.29.177.75` |

服务探活（都是活的）：

| 端口 | 实测 | 结论 |
|---|---|---|
| 80 | 200 | 正常 |
| 8081 | `/api/health` 200，`key_configured: true` | 聊天代理活着，且已配 key |
| 8082 | WebSocket 握手 101 | 五子棋活着 |
| 8083 | WebSocket 握手 101 | 斗地主活着 |
| 8084 | `/api/scores?game=flap` 200 | 成绩服务活着 |

### ⚠ 隐患 1：8082 / 8083 各有两个进程世代同时占端口

- 8082：PID 60136（11-10 16:37 启动）+ 66084（11-13 10:44 启动）
- 8083：PID 59744（11-10 16:37 启动）+ 75096（11-13 10:44 启动）

两批都在 LISTENING（`SO_REUSEADDR`），新连接会随机落到其中一个进程，而房间表是各进程独立的内存 → 可能表现为「房间号不存在 / 朋友进不来」。

根因：`C:\Program Files\PyManager\python.exe` 是启动器，真正跑服务的是它的 `pythoncore-3.14` 子进程。`ops\restart.ps1` 用 `Start-Process` 拿到的 PID 是**启动器**（`server\logs\*.pid` 里的 81740 / 82664 / 81660 就是启动器），`Stop-Process` 只杀启动器，子进程变孤儿继续占端口。

修法建议（待批准）：全部 `taskkill /T /F` 清干净后各起一份，并把 `restart.ps1` 的停止逻辑改成按命令行匹配杀整棵树（`Get-CimInstance Win32_Process | ? CommandLine -like "*gomoku_ws.py*" | % { taskkill /T /F /PID $_.ProcessId }`）。

## 二、页面控制台（headless Chromium，10 个页面）

| 页面 | 结果 |
|---|---|
| index / help / display / songs / games / gomoku / flap / doudizhu / changelog / gomoku-online | 全部加载成功，**无 JS 报错、无 4xx 资源、无破图** |

- `songs.html`：94 张卡片，计数显示 94，搜索「セツナ」命中 1 首，难度筛选可用，曲绘正常加载。
- `doudizhu.html`：大厅渲染正常（快速加入 / 创建房间 / 加入房间等按钮齐），无报错。
- `gomoku.html`：只有 WebGL `GPU stall due to ReadPixels` 性能提示（无头环境特有，非缺陷）。
- 全站唯一的 `net::ERR_ABORTED` 是 `angel-clover.mp3`：`preload="metadata"` 取到元数据后主动中断，正常现象。

截图：`docs\shot-index.png`、`shot-songs.png`、`shot-doudizhu.png`。

## 三、server\config.json —— **不存在**

- `C:\huahua\server` 下只有 `config.example.json`，全盘也搜不到 chat_proxy 的 `config.json`。
- 但聊天现在是好的：8081 报 `key_configured: true`，`allowed_origins` 是三个域名，预检 `OPTIONS /api/chat` 返回 204 且 `Access-Control-Allow-Origin: http://minoribot-qiz.art`。
- 说明 11-08 09:33 启动时读过 config.json，**文件后来被删了**，配置只在内存里。

**风险（高）**：现在只要重启 chat_proxy，就会回落到默认配置 —— 无 API Key、`allowed_origins` 为空、端口 8080（不是 8081）。前端把地址写死成 `http://minoribot-qiz.art:8081/api/chat`，结果是聊天直接不可用，且没有备份可还原。

要修必须先拿到 AstrBot 的 API Key（AstrBot WebUI → 设置 → OpenAPI），我没有也不该去翻。

## 四、changelog.html

- 最新条目 `v1.9 · 2026-11-10`（斗地主上线，曲库 92 首）。
- 但线上文件全部是 **2026-12-01 17:27** 重建的，`assets\data\music.json` 已是 **94 首**。
- 即：12-01 那次改动没有补更新日志，违反约定「页面文案改动要同步更新 changelog」。

## 五、备份

本次没有任何改动，无需备份；后续动手前先 `Copy-Item xxx.html xxx.html.bak`。

---

## 六、与交接说明不一致 / 需要更正的

1. **`server\config.json` 不存在**（说明第 4、10 节都说它存在）——见第三节，属高危。
2. **防火墙三个配置文件全部关闭**（Domain/Private/Public 都是 `Enabled: False`），也没有 8082/8083/8084 的放行规则。说明第 4 节写「防火墙需放行 8082 8083 8084」，实际是整台机器不设防。当前对公网监听：80、135、445、3389、5985、6185（AstrBot WebUI）、6999、8081、8082、8083、8084、8111。
3. **8081 并非「内部使用」**：监听 `0.0.0.0:8081`，公网可直接访问（有 Origin 白名单和限流，但暴露面比说明大）。
4. **`/server/` 可被浏览器直接下载**：`http://minoribot-qiz.art/server/scores.json` 返回 200（内含玩家 IP），`config.example.json` 也 200。现在只是「恰好」没有 config.json；**一旦按说明恢复 config.json，API Key 会被 `http://域名/server/config.json` 直接下载**。建议在 `web.config` 里加 `<hiddenSegments><add segment="server" /></hiddenSegments>`。
   - 注：`.py` / `.md` / `.ps1` 现在 404 是因为 IIS 没配这些 MIME（404.3），不是安全策略，别当保障。
5. **多出一个 `gomoku-online.html`**（11-09 的遗留独立联机页）：无导航入口、页脚没有备案号。`gomoku.html` 已内嵌联机功能，此页可考虑删除或补齐。
6. **曲绘 95 张 vs 曲目 94 首**，多 1 张（历史残留，无害）。
7. `web.config.broken` 是坏文件残留（含游离 `<action>`），可删；当前 `web.config` 没有反向代理规则，聊天走的是直连 8081，与 `chat.js` 注释里的「同源 /api/chat」说法不符（但功能可用）。
