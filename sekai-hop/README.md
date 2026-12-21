# 世界跳跳 · SEKAI Hop（本地化副本）

> **个人自用的仿制版本。** 玩法、3D 模型、贴图、音效、结算 BGM、角色语音、UI 图片与文案均来自
> Bilibili Toy《SEKAI Hop · 世界跳跳》（<https://www.bilibili.com/toy/sekai-jump/index.html>），
> 这里只是把它们下载到本地运行。素材版权归原作者与官方所有，**请勿公开再分发**。

## 目录

```
sekai-hop/
├─ index.html                游戏页面（已去掉 B 站外壳的三段内联脚本）
├─ assets/index-BE8tToee.js  主脚本（Three.js + 自定义模型加载 + 游戏逻辑）
├─ assets/index-BJIoqUy2.css 游戏样式
├─ ui/                       判定字、COMBO 数字等 UI 图（25 张）
├─ audio/                    音效 wav、结算 BGM（result-bgm.m4a）
├─ audio/chara/              25 条角色语音
├─ models/<角色 id>/          31 位角色：model.bin + body / eye / mouth 贴图
│                             （n25-miku 另有 acc.bin 与配件贴图）
├─ fetch-assets.mjs          重新下载 + 打补丁（幂等）
└─ serve.mjs                 本地预览用静态服务器（显式声明 MIME）
```

## 与原站的差别

| 项目 | 说明 |
|---|---|
| B 站外壳 | 移除 `index.html` 里三段内联脚本：首屏埋点（`toy-shell-ability`）、性能上报（`__TOY_PERF__`）、顶层跳转 |
| 默认角色 | `vs-miku`（初音未来）→ **`mmj-minori`（花里实乃里）**，默认组合 `mmj` |
| 周排行榜 | 依赖 B 站 Toy SDK（按 `/toy/xxx/` 路径门控加载）；本地路径不会加载，离线时自动退回本机成绩 |
| 资源 | 全部本地化，运行时不请求任何外部域名 |

主脚本里的 B 站 Toy SDK 加载逻辑是路径门控的（`/^\/toy\/[^/]+\//`），放在 `/sekai-hop/` 下不会触发，
所以没有额外剥离；`fetch-assets.mjs` 只改了 4 处默认角色相关的字符串。

## 本地预览

主脚本是 `<script type="module">`，浏览器会严格校验 MIME；部分 Python 版本的 `http.server`
把 `.js` 映射成 `text/plain`，游戏会一直停在「载入中」。用自带的服务器：

```powershell
node sekai-hop/serve.mjs 8131
# http://127.0.0.1:8131/hop.html          站点外壳页
# http://127.0.0.1:8131/sekai-hop/index.html   游戏本体
```

线上是 IIS：`.js` / `.png` / `.mp3` / `.wav` 都是默认 MIME；`.bin`（模型）与 `.m4a`（结算 BGM）
已在仓库根目录 `web.config` 里用 `<remove>` + `<mimeMap>` 显式声明，避免旧版 IIS 返回 404.3。

## 重新抓取

```powershell
node sekai-hop/fetch-assets.mjs
```

- 已存在且非空的文件会跳过，只补缺失项；
- `index.html` 会重新下载并再次剥离外壳脚本；
- 默认角色补丁已存在时不会重复打（脚本会检测 `Wd=\`mmj-minori\``）。

## 存档

本机 `localStorage` 键 `sekai-jump-save-v1`：`best` / `bestCombo` / `plays` / `jumps` / `muted` /
`resultBgm` / `character`。清掉它之后默认角色回到花里实乃里。

## 素材来源与许可

- 模型：`MySEKAI SD 角色模型（31 名）`（原站「关于本作」注明）
- 判词 / 贴图：`プロジェクトセカイ V3 皮肤 · Sonolus SEKAI`
- 音效：Kenney · Digital Audio / Interface Sounds
- 结算 BGM：《朋友的酒 DJ》· 活跃黑江乐
- 字体：原站未打包字体文件，使用系统字体

以上均为原站声明的来源；本副本仅供个人自用。
