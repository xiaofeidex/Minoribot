# 歌词 JSON 字段说明

文件：`assets/data/ktv/<musicId>.json`（来自 `https://jp-master.unipjsk.com/lyrics/<id>.<hash>.json`，原样保存）

## 顶层

| 字段 | 说明 |
|---|---|
| `musicId` | 曲目 id，对应 `musics.json` 的 id |
| `duration` | 音频长度（秒），和实际 mp3 基本一致 |
| `vocalId` | 这个歌词对应哪个演唱版本，去 `musicVocals` 里查 `assetbundleName` |
| `performers[]` | 这首歌的演唱者列表，**所有 `performerIds` 都从这里对** |
| `lines[]` | 歌词行，按时间排好 |
| `format` | 一般 `bilingual_json`；个别老歌没有 `lines`（只有 `lrc`/`wordLines`），直接跳过 |

## performers[]

```json
{ "performerId": "歌唱者-05", "name": "花里みのり", "characterId": 5 }
```

- `performerId` 是**这首歌内部**的 id（形如 `歌唱者-05`），只在 `lines[].segments` 里引用
- `characterId` 才是全局角色 id（1~26，见 `data/colors.json`）
- 同样一个角色在不同歌里的 `performerId` 可能不同，**必须按 `characterId` 落色**

## lines[]

| 字段 | 说明 |
|---|---|
| `start` / `end` | 该行的起止秒数（相对音频文件，不是相对演唱起点） |
| `text` | 原文（日文 / 英文），**带注音的位置以它为准** |
| `translation` | 中文翻译，可能缺 |
| `romaji` | 罗马音，可能缺 |
| `segments[]` | 这一行怎么分给不同的人唱，见下 |
| `ruby[]` | 注音位置，见下 |
| `performerIds` | 行级别的人，实际数据里基本是空数组，**以 `segments` 为准** |

## segments[]

```json
{ "text": "消えたい言葉を捜して", "performerIds": ["歌唱者-22"] }
{ "text": "yeah yeah yeah yeah", "performerIds": ["05","06","07","08"] }
```

- 一段一个 `performerIds` 数组
- **1 个 id** = 独唱
- **多个 id** = 齐唱，前端按空格分词、把词依次分给这些人
- 括号内的内容（`(oh yeah)`）要当成一个词，不要拆

## ruby[]

```json
{ "from": 0, "to": 1, "reading": "さみ" }
```

- `from`/`to` 是 `text` 的字符下标，**左闭右开**
  - `"寂しくて…"`：`{0,1}` = `寂`，`{7,9}` = `一人`
- 把 `text.slice(from, to)` 包进 `<ruby>…<rt>reading</rt></ruby>`
- 有重叠就先跳过该条，别把 HTML 嵌套弄乱

## 时间对齐

- 音频里**没有**偏移，`start` 直接就是 `audio.currentTime` 的秒数
- 前奏空白由索引里的 `introSkip` 负责跳过，不要改 `start`

## 已知的脏数据

- 部分老歌 `lines: []`（如 id=1 Tell Your World）→ 索引里排除
- 个别行 `end` 缺失 → 用下一行的 `start` 兜底
- 个别翻译缺失 → 前端不渲染那一行即可
