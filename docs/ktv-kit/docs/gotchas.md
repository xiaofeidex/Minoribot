# 踩坑记录（都真实发生过，别再踩）

## 1. jp-master 强制 brotli

`Accept-Encoding: identity` / `gzip` / `deflate` 都被无视，永远 `Content-Encoding: br`。
Python `urllib` 拿到的是二进制乱码。

- 装 `brotli`：`pip install brotli` 后 `brotli.decompress(raw)`
- 或者用 PowerShell 的 `.NET HttpClient`（`AutomaticDecompression = All` 会解 br）
- `curl.exe --compressed` **不行**——Windows 自带 curl 没编 brotli，会报 `Unrecognized content encoding type`

`build_all.py` 两种都支持，会自动选。

## 2. 歌词接口没有 CORS

`https://jp-master.unipjsk.com/lyrics/*` 不返回 `Access-Control-Allow-Origin`，
从我们域名 `fetch` 直接 `TypeError: Failed to fetch`（`player_lyrics` 那种站能读，
是因为它自己域名一致或有代理）。

**结论**：歌词必须落到站内。别想着前端直连。

## 3. 多人齐唱被涂成一个人的颜色

`segments[].performerIds` 是数组。只取 `[0]` 会让整句变成第一个人的颜色。
正确做法：按空格分词，把词按人数分配（4 人 4 个 yeah → 一人一个）。

## 4. 括号里的内容被切成两半

按空格硬切会把 `(oh yeah)` 切成 `(oh` 和 `yeah)`，两个颜色，很难看。
分词时要做括号配对：遇到 `(` 把深度 +1，`(` 配对到 `)` 才算一个词。

## 5. 字幕每个词各占一行

两行字幕容器用了 `display:flex; flex-direction:column`，导致 `renderLine()`
输出的每个 `<span class="ktv-seg">` 都变成独立 flex item，竖着排。

**修法**：容器 `flex-direction: row` + `align-items:center`，
内容外面再包一层 `<span class="ktv__text">`，让分词保持 inline。

## 6. 字幕颜色发灰

字幕容器类名从 `.ktv__line` 改成 `.ktv__row` 后，着色选择器没跟着改，
结果字幕匹配到了**歌词列表**的规则（压暗 26% 的 `--ct`），看着像蒙了一层灰。

**修法**：列表规则加作用域 `.ktv-line.is-current .ktv-seg`，
字幕规则单独写 `.ktv__row .ktv-seg { color: var(--co) }`（只压暗 8%）。

官方色都很浅（实乃里 `#ffccaa`），必须压暗一点才能当正文，但压太狠就发灰。

## 7. 歌词列表不会滚到当前行

用 `li.offsetTop` 算滚动位置是错的——`offsetTop` 参照的是最近的定位祖先，
不是滚动容器。实测偏了几百像素。

**修法**：用 `getBoundingClientRect()` 求 `li` 和容器的差值再累加 `scrollTop`。

## 8. 前奏空白

`shake it!` 的 mp3 开头约 7.6 秒是静音，直接播会有很长的空等。

- 索引里给每首歌算一个 `introSkip = min(首句 start - 1.5, 8)`
- 三个地方都要兜：`loadedmetadata`、`play`、进度条 `seek`
- 别去掉这个上限 8 秒——有些歌首句在 20 秒后，那是**有音乐的间奏**，不能整段跳过

## 9. 卡面 404

`member_cutout/<assetbundle>/normal.png` 不是每张卡都有（尤其新卡 / 特训后），
所以必须 HEAD 验证后只保留 200 的，否则页面上一堆破图。

## 10. 版本号缓存

站点静态资源带 `?v=`，改完 `ktv.js` / `ktv.css` 一定要改 `ktv.html` 里的版本号，
否则用户（和你自己）看到的还是旧文件。
