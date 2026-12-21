/**
 * SEKAI Hop · 世界跳跳 —— 素材本地化脚本（个人自用仿制）
 *
 *   node sekai-hop/fetch-assets.mjs
 *
 * 做三件事：
 *   1. 把原站（bilibilitoy.com/toy/sekai-jump）的 index.html / JS / CSS / 模型 / 贴图 /
 *      音效 / BGM / 角色语音 / UI 图片全部下载到本目录，保持原有相对路径；
 *   2. 去掉 index.html 里只属于 B 站外壳的三段内联脚本（首屏埋点、性能上报、顶层跳转）；
 *   3. 把主脚本里的默认角色从 vs-miku 改成 mmj-minori（花里实乃里）、默认组合改成 mmj。
 *
 * 幂等：已存在且非空的文件会跳过；补丁已打过的脚本不会重复打。
 * 原站 bundle 里的 B 站 Toy SDK 是按 pathname（/toy/xxx/）门控加载的，
 * 放在本站 /sekai-hop/ 下不会触发，因此不需要额外剥离。
 */

import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = "https://www.bilibilitoy.com/toy/sekai-jump/";
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" };

/* ---------------- 角色表（来自原 bundle 的 Ud） ---------------- */
const CHARS = [
  ["ln-ichika", 101, "ichika_1.mp3"],
  ["ln-saki", 102, "saki_1.mp3"],
  ["ln-honami", 103, "honami_1.mp3"],
  ["ln-shiho", 104, "shiho_1.mp3"],
  ["ln-miku", 127, "miku_leo_1.mp3"],
  ["mmj-minori", 105, "minori_1.mp3"],
  ["mmj-haruka", 106, "haruka_1.mp3"],
  ["mmj-airi", 107, "airi_1.mp3"],
  ["mmj-shizuku", 108, "shizuku_1.mp3"],
  ["mmj-miku", 128, "miku_mmj_1.mp3"],
  ["vbs-kohane", 109, "kohane_1.mp3"],
  ["vbs-an", 110, "an_1.mp3"],
  ["vbs-akito", 111, "akito_1.mp3"],
  ["vbs-toya", 112, "toya_1.mp3"],
  ["vbs-miku", 129, "miku_vbs_1.mp3"],
  ["wxs-tsukasa", 113, "tsukasa_1.mp3"],
  ["wxs-emu", 114, "emu_1.mp3"],
  ["wxs-nene", 115, "nene_1.mp3"],
  ["wxs-rui", 116, "rui_1.mp3"],
  ["wxs-miku", 130, "miku_wxs_1.mp3"],
  ["n25-kanade", 117, "kanade_1.mp3"],
  ["n25-mafuyu", 118, "mafuyu_1.mp3"],
  ["n25-ena", 119, "ena_1.mp3"],
  ["n25-mizuki", 120, "mizuki_1.mp3"],
  ["n25-miku", 131, "miku_25ji_1.mp3", true], // acc: 额外配件模型与贴图
  ["vs-miku", 121],
  ["vs-rin", 133],
  ["vs-len", 139],
  ["vs-luka", 142],
  ["vs-meiko", 149],
  ["vs-kaito", 155],
];

const UI_IMAGES = [
  "judge-perfect.png",
  "judge-great.png",
  "judge-good.png",
  "combo-label.png",
  "combo-label-ap.png",
  ...Array.from({ length: 10 }, (_, i) => `combo-${i}.png`),
  ...Array.from({ length: 10 }, (_, i) => `combo-ap-${i}.png`),
];

const SFX = [
  "soft-ui.wav",
  "soft-charge.wav",
  "soft-jump.wav",
  "soft-land-good.wav",
  "soft-land-great.wav",
  "soft-land-perfect.wav",
  "soft-fall.wav",
  "result-bgm.m4a",
];

const CORE = ["assets/index-BE8tToee.js", "assets/index-BJIoqUy2.css"];

function buildList() {
  const files = [...CORE];
  for (const name of UI_IMAGES) files.push(`ui/${name}`);
  for (const name of SFX) files.push(`audio/${name}`);
  for (const [id, tex, voice, acc] of CHARS) {
    files.push(`models/${id}/model.bin`);
    files.push(`models/${id}/tex_sd_${tex}_001_body.png`);
    files.push(`models/${id}/tex_sd_${tex}_001_eye.png`);
    files.push(`models/${id}/tex_sd_${tex}_001_mouth.png`);
    if (acc) {
      files.push(`models/${id}/acc.bin`);
      files.push(`models/${id}/tex_acc_0685_01_C.png`);
    }
    if (voice) files.push(`audio/chara/${voice}`);
  }
  return files;
}

async function existsNonEmpty(path) {
  try {
    const s = await stat(path);
    return s.size > 0;
  } catch {
    return false;
  }
}

async function download(rel, attempts = 4) {
  const dest = join(HERE, rel);
  if (await existsNonEmpty(dest)) return { rel, skipped: true, bytes: (await stat(dest)).size };
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(BASE + rel, { headers: UA });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length) throw new Error("empty body");
      await mkdir(dirname(dest), { recursive: true });
      await writeFile(dest, buf);
      return { rel, bytes: buf.length };
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 400 + i * 800));
    }
  }
  return { rel, error: String(lastError && lastError.message ? lastError.message : lastError) };
}

async function pool(items, limit, worker) {
  const out = [];
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const item = items[cursor++];
      out.push(await worker(item));
    }
  });
  await Promise.all(runners);
  return out;
}

/* ---------------- index.html：去掉 B 站外壳脚本 ---------------- */
async function fetchIndexHtml() {
  const res = await fetch(BASE + "index.html", { headers: UA });
  if (!res.ok) throw new Error(`index.html HTTP ${res.status}`);
  let html = await res.text();
  const before = html.length;
  html = html.replace(/<script>([\s\S]*?)<\/script>/g, (whole, body) => {
    const isShell =
      body.includes("toy-shell-ability") ||
      body.includes("__TOY_PERF__") ||
      body.includes('location.replace("https://www.bilibili.com/toy/sekai-jump/index.html")');
    return isShell ? "" : whole;
  });
  html = html.replace(/^\s*$\n/gm, "");
  await writeFile(join(HERE, "index.html"), html, "utf8");
  console.log(`index.html  ${before} → ${html.length} 字节（已移除 B 站外壳脚本）`);
}

/* ---------------- 主脚本：默认角色改成实乃里 ---------------- */
const PATCHES = [
  ["Wd=`vs-miku`", "Wd=`mmj-minori`"],
  ["Gd.get(e)??Gd.get(`vs-miku`)", "Gd.get(e)??Gd.get(`mmj-minori`)"],
  ["Z.character||`vs-miku`", "Z.character||`mmj-minori`"],
  ["this.unit=`vs`,this.charId=`vs-miku`", "this.unit=`mmj`,this.charId=`mmj-minori`"],
];

async function patchBundle() {
  const file = join(HERE, "assets/index-BE8tToee.js");
  let js = await readFile(file, "utf8");
  if (js.includes("Wd=`mmj-minori`")) {
    console.log("主脚本：默认角色补丁已存在，跳过");
    return;
  }
  let applied = 0;
  for (const [from, to] of PATCHES) {
    const count = js.split(from).length - 1;
    if (!count) {
      console.warn(`  ! 未找到待替换片段：${from}`);
      continue;
    }
    js = js.split(from).join(to);
    applied += count;
  }
  if (!applied) throw new Error("主脚本补丁一处都没打上，bundle 结构可能变了");
  await writeFile(file, js, "utf8");
  console.log(`主脚本：默认角色 → mmj-minori / mmj（替换 ${applied} 处）`);
}

/* ---------------- main ---------------- */
const list = buildList();
console.log(`准备下载 ${list.length} 个文件 → ${HERE}`);

const results = await pool(list, 6, (rel) => download(rel));
const failed = results.filter((r) => r.error);
const fetched = results.filter((r) => !r.error && !r.skipped);
const skipped = results.filter((r) => r.skipped);
const total = results.reduce((sum, r) => sum + (r.bytes || 0), 0);

console.log(
  `下载完成：新下载 ${fetched.length}，已存在跳过 ${skipped.length}，失败 ${failed.length}，合计 ${(total / 1048576).toFixed(1)} MB`
);
for (const f of failed) console.log(`  ! ${f.rel}  ${f.error}`);
if (failed.length) process.exitCode = 1;

if (!failed.some((f) => f.rel.startsWith("assets/"))) {
  await fetchIndexHtml();
  await patchBundle();
}
console.log("完成。本地预览：python -m http.server 8000 → http://127.0.0.1:8000/sekai-hop/index.html");
