#!/usr/bin/env node
/**
 * 抓取 Google Fonts 的 latin 子集 woff2，落到 public/fonts/local/ 并重写
 * public/fonts/local-fonts.css 与 data/local-fonts.json。
 *
 * 为什么需要它：字体是唯一「用户可感知」的外部运行时依赖（首屏打境外 CDN，
 * 且 fonts.googleapis.cn 镜像实测会超时）。自托管后，加载器对已托管家族不再发
 * 任何外网请求（见 utils/fonts/google-fonts.ts 的 isLocallyHosted 分支）。
 *
 * 只抓 latin 子集：中文继续走系统栈（CJK webfont 动辄数 MB，不适合入库）。
 * 只抓开源字体：商业字体（如 Signifier）不能托管，应替换。
 *
 * 用法：
 *   npm run fonts:fetch -- --families "Inter,Lora" --weights 400,700
 *   npm run fonts:fetch -- --families "Inter" --dry-run
 *
 * 生成后请提交 public/fonts/local/**、public/fonts/local-fonts.css、data/local-fonts.json。
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const CSS_ORIGIN = "https://fonts.googleapis.com/css2";
const MANIFEST = join("data", "local-fonts.json");
const CSS_OUT = join("public", "fonts", "local-fonts.css");
const FONT_DIR = join("public", "fonts", "local");

const argOf = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
};

const families = (argOf("--families", "") ?? "")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
const weights = (argOf("--weights", "400,700") ?? "400,700")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
const dryRun = process.argv.includes("--dry-run");

if (families.length === 0 && !process.argv.includes("--rebuild")) {
  console.error(
    "[fonts:fetch] 需要 --families，例如：npm run fonts:fetch -- --families \"Inter,Lora\" --weights 400,700"
  );
  process.exit(2);
}

const kebab = (value) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));

if (process.argv.includes("--rebuild")) {
  rebuildFromDisk();
  process.exit(process.exitCode ?? 0);
}

/** 从磁盘重建清单与 CSS：只收「请求的字重全部存在」的家族。 */
function rebuildFromDisk() {
  const required = weights;
  const families = {};
  // 目录名是 kebab-case，展示名必须沿用**字体目录快照里的真实拼写**（如 JetBrains Mono），
  // 否则 isLocallyHosted("JetBrains Mono") 会匹配不到、静默回退 CDN。
  // 不用旧清单做映射：旧清单可能已被错误拼写污染（本次就踩过）。
  let catalogFamilies = [];
  try {
    catalogFamilies = JSON.parse(readFileSync(join("data", "font-catalog.json"), "utf8")).families ?? [];
  } catch {
    catalogFamilies = [];
  }
  const familyByDir = Object.fromEntries(catalogFamilies.map((family) => [kebab(family), family]));
  for (const dir of readdirSync(FONT_DIR, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const files = {};
    for (const weight of required) {
      const rel = `fonts/local/${dir.name}/${weight}.woff2`;
      if (existsSync(join("public", rel))) files[weight] = "/" + rel;
    }
    if (Object.keys(files).length !== required.length) continue;
    const family =
      familyByDir[dir.name] ??
      dir.name
        .split("-")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ");
    families[family] = {
      weights: Object.keys(files),
      files,
      license: "OFL-1.1",
      licenseSource: `https://fonts.google.com/specimen/${encodeURIComponent(family).replace(/%20/g, "+")}`,
    };
  }
  writeFileSync(
    MANIFEST,
    JSON.stringify({ ...manifest, generatedAt: new Date().toISOString().slice(0, 10), families }, null, 2) + "\n",
    "utf8"
  );
  writeCss(families);
  console.log(`[fonts:fetch] 已从磁盘重建清单：${Object.keys(families).join("、") || "（空）"}`);
}

function writeCss(families) {
  const faces = Object.entries(families).flatMap(([family, entry]) =>
    (entry.weights ?? []).map(
      (weight) => `@font-face {\n  font-family: "${family}";\n  font-style: normal;\n  font-weight: ${weight};\n  font-display: swap;\n  src: url("${entry.files[weight]}") format("woff2");\n  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;\n}`
    )
  );
  writeFileSync(
    CSS_OUT,
    "/* 自动生成：npm run fonts:fetch（勿手改） */\n" + faces.join("\n\n") + "\n",
    "utf8"
  );
}

const entries = {};

/** 带一次重试的 fetch（字体 CDN 实测会偶发超时）。 */
async function fetchWithRetry(url, attempts = 2) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fetch(url, {
        headers: { "User-Agent": UA },
        signal: AbortSignal.timeout(45000),
      });
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
    }
  }
  throw lastError;
}

/** 从一份 CSS 里解析「字重 → latin woff2 URL」。 */
function parseLatinFaces(css) {
  const map = {};
  for (const block of css.split("@font-face").slice(1)) {
    if (!/unicode-range:[^;]*U\+0000-00FF/i.test(block)) continue;
    const weight = block.match(/font-weight:\s*([0-9]{3})/i)?.[1];
    const url = block.match(/url\((https:\/\/[^)]+\.woff2)\)/i)?.[1];
    if (weight && url) map[weight] = url;
  }
  return map;
}

for (const family of families) {
  const files = {};
  let faces;
  try {
    const cssRes = await fetchWithRetry(
      `${CSS_ORIGIN}?family=${encodeURIComponent(family)}:wght@${weights.join(";")}&display=swap`
    );
    if (!cssRes.ok) {
      console.error(`[fonts:fetch] ${family}: CSS HTTP ${cssRes.status}`);
      process.exitCode = 1;
      continue;
    }
    faces = parseLatinFaces(await cssRes.text());
  } catch (error) {
    console.error(`[fonts:fetch] ${family}: CSS 拉取失败（${String(error).slice(0, 60)}）`);
    process.exitCode = 1;
    continue;
  }

  // 可变字体：同一 URL 覆盖多个字重时只落一份文件，多个字重指向它
  const seenUrl = new Map();
  for (const weight of weights) {
    const url = faces[weight];
    if (!url) {
      console.error(`[fonts:fetch] ${family}@${weight}: 找不到 latin woff2`);
      process.exitCode = 1;
      continue;
    }
    if (seenUrl.has(url)) {
      files[weight] = seenUrl.get(url);
      continue;
    }
    const relative = `fonts/local/${kebab(family)}/${weight}.woff2`;
    files[weight] = "/" + relative;
    seenUrl.set(url, files[weight]);
    if (dryRun) {
      console.log(`[fonts:fetch] 将下载 ${url} → public/${relative}`);
      continue;
    }
    let binary;
    try {
      binary = await fetchWithRetry(url);
    } catch (error) {
      console.error(`[fonts:fetch] ${family}@${weight}: 下载失败（${String(error).slice(0, 60)}）`);
      process.exitCode = 1;
      continue;
    }
    if (!binary.ok) {
      console.error(`[fonts:fetch] ${family}@${weight}: 下载失败 HTTP ${binary.status}`);
      process.exitCode = 1;
      continue;
    }
    mkdirSync(join(FONT_DIR, kebab(family)), { recursive: true });
    writeFileSync(join("public", relative), Buffer.from(await binary.arrayBuffer()));
    console.log(`[fonts:fetch] ${family}@${weight} → public/${relative}`);
  }

  if (Object.keys(files).length !== weights.length) {
    console.error(
      `[fonts:fetch] ${family}: 只拿到 ${Object.keys(files).length}/${weights.length} 个权重，不写入清单（避免缺字重时静默回退）`
    );
    process.exitCode = 1;
    continue;
  }
  entries[family] = {
    weights: Object.keys(files),
    files,
    license: "OFL-1.1",
    licenseSource: `https://fonts.google.com/specimen/${encodeURIComponent(family).replace(/%20/g, "+")}`,
  };
}

const filesOnly = process.argv.includes("--files-only");

if (!dryRun && !filesOnly) {
  const merged = { ...(manifest.families ?? {}), ...entries };
  writeFileSync(
    MANIFEST,
    JSON.stringify(
      {
        ...manifest,
        generatedAt: new Date().toISOString().slice(0, 10),
        families: merged,
      },
      null,
      2
    ) + "\n",
    "utf8"
  );

  const faces = Object.entries(merged).flatMap(([family, entry]) =>
    (entry.weights ?? []).map(
      (weight) => `@font-face {
  font-family: "${family}";
  font-style: normal;
  font-weight: ${weight};
  font-display: swap;
  src: url("${entry.files[weight]}") format("woff2");
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}`
    )
  );
  writeFileSync(
    CSS_OUT,
    "/* 自动生成：npm run fonts:fetch（勿手改） */\n" + faces.join("\n\n") + "\n",
    "utf8"
  );
  console.log(`[fonts:fetch] 已更新 ${MANIFEST} 与 ${CSS_OUT}（${Object.keys(merged).length} 个家族）`);
}
