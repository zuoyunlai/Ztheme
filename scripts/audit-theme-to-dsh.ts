#!/usr/bin/env node --import tsx
/**
 * ztheme → DSH 转换器的回归体检（手动跑，不进 verify：42 套要起 42 次子进程，约一分钟）。
 *
 * 查什么：把 42 套预设逐个喂给 scripts/ztheme-to-dsh.mjs，拿到转换结果后交给
 * **插件自己的派生引擎**（client.js 的 buildCustomTokens）算出完整令牌表，再看每条面层链
 * （底色 → layer-1 → layer-2 → layer-3 → layer-4）是否只剩一个方向。
 *
 * 为什么不能只看转换器输出的那几个键：转换器只出「它覆盖或修补过的层」，没出的层由插件按
 * base + 4/8/12/16% 派生。只看输出会把「卡片亮、派生层暗」这类混合整个漏掉——这正是
 * docs/specs/ztheme-surface-ladder.md §10 里那个 30/42 的来源。
 *
 * 没装插件（或指不到 --plugin）时退回「只看转换器输出」的模式，并明确打印覆盖缺口。
 *
 * 已知例外写在 KNOWN 里并带理由；例外不再命中会报 stale，和门禁的声明生命周期同一规矩。
 *
 * 用法：
 *   node --import tsx scripts/audit-theme-to-dsh.ts                   # 体检 42 套
 *   node --import tsx scripts/audit-theme-to-dsh.ts --strict          # 方向混合一律判红
 *   node --import tsx scripts/audit-theme-to-dsh.ts --fixture web-1    # 只把某套写成转换器的输入 json
 *   node --import tsx scripts/audit-theme-to-dsh.ts --plugin <dir>     # 指定插件目录
 *   node --import tsx scripts/audit-theme-to-dsh.ts --converter <path> # 换一份转换器做对照
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { defaultPresets } from "../utils/theme-presets";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

const args = process.argv.slice(2);
const strict = args.includes("--strict");
const valueOf = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const CONVERTER = resolve(valueOf("--converter") ?? join(HERE, "ztheme-to-dsh.mjs"));

/**
 * 已知的方向混合。两类，都不是转换器的锅：
 *  - 作者自己在浅色里把浮层放到卡片的另一侧（契约里已声明 accepted）；
 *  - HSL 明度对高饱和色失真，oklab 下其实是单调的。
 */
const KNOWN: Record<string, string> = {
  "catppuccin:light": "浮层取 Latte 的 surface0 灰面板，作者刻意压暗，契约 accepted",
  "starry-night:light": "浮层用主题签名米色，比卡片更亮，契约 accepted",
  "bubblegum:light": "HSL 明度对高饱和粉/黄失真，oklab 下是 +0.010 / +0.050 单调",
};

/** 小于这个值的相邻差当作同一层（四舍五入与近白/近黑的噪声）。 */
const FLAT = 0.01;

const CHAIN = [
  "--dsw-alias-bg-base",
  "--dsw-alias-bg-layer-1",
  "--dsw-alias-bg-layer-2",
  "--dsw-alias-bg-layer-3",
  "--dsw-alias-bg-layer-4",
];

type Styles = { light?: Record<string, string>; dark?: Record<string, string> };
type TokenTable = Record<string, string>;
const presets = defaultPresets as unknown as Record<string, { styles: Styles }>;

/** 找插件目录：显式 → ~/.dsh 下的各 profile 与安装目录。找不到返回 null。 */
function findPlugin(): string | null {
  const explicit = valueOf("--plugin");
  if (explicit) return existsSync(join(explicit, "client.js")) ? resolve(explicit) : null;
  const home = process.env.USERPROFILE || process.env.HOME || "";
  const candidates: string[] = [];
  for (const base of [join(home, ".dsh", "profiles"), join(home, ".dsh")]) {
    if (!existsSync(base)) continue;
    try {
      for (const name of readdirSync(base)) {
        candidates.push(join(base, name, "node_modules", "dsh-zhuoer-theme"));
        candidates.push(join(base, name, "dsh-zhuoer-theme"));
      }
    } catch {
      /* 读不了就当没装 */
    }
  }
  candidates.push(join(home, ".dsh", "profiles", "desktop", "node_modules", "dsh-zhuoer-theme"));
  return (
    candidates.find((c) => existsSync(join(c, "client.js")) && existsSync(join(c, "themes.mjs"))) ??
    null
  );
}

/** 把 client.js 里 #region derive 的那段抠出来，连同它依赖的小工具一起编译成函数。 */
function loadEngine(pluginDir: string, themes: { THEMES: unknown; THEME_IDS: unknown }) {
  const src = readFileSync(join(pluginDir, "client.js"), "utf8");
  const start = src.indexOf("// #region derive");
  const end = src.indexOf("// #endregion derive");
  if (start < 0 || end < 0) throw new Error("client.js 里找不到 #region derive 标记");
  const region = src.slice(start, end);

  const grabFn = (name: string) => {
    const at = src.indexOf("function " + name + "(");
    if (at < 0) throw new Error("找不到 function " + name);
    const open = src.indexOf("{", at);
    let depth = 0;
    let i = open;
    let inString = false;
    let escaped = false;
    for (; ; i++) {
      const c = src[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (c === "\\") escaped = true;
        else if (c === '"') inString = false;
        continue;
      }
      if (c === '"') {
        inString = true;
        continue;
      }
      if (c === "{") depth++;
      else if (c === "}") {
        depth--;
        if (depth === 0) {
          i++;
          break;
        }
      }
    }
    return src.slice(at, i);
  };

  const helpers = [
    "hexHsl",
    "hslHex",
    "zrLin",
    "parseHexColor",
    "toHexColor",
    "zrHexLum",
    "zrRatio",
    "zrContrast",
  ]
    .map(grabFn)
    .join("\n");
  const make = new Function(
    "THEMES",
    "THEME_IDS",
    helpers +
      "\n" +
      grabFn("sanitizeCustomSpec") +
      "\n" +
      region +
      "\nreturn { buildCustomTokens, sanitizeCustomSpec };"
  ) as (
    t: unknown,
    ids: unknown
  ) => {
    buildCustomTokens: (spec: unknown, mode: "light" | "dark") => TokenTable;
    sanitizeCustomSpec: (spec: unknown) => unknown;
  };
  return make(themes.THEMES, themes.THEME_IDS);
}

function hslLightness(hex: string): number | null {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return null;
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
}

/** 把一套预设写成转换器吃的本地 json（形状同 /r/themes 的 cssVars）。 */
function fixtureOf(slug: string): { dir: string; file: string } {
  const dir = mkdtempSync(join(tmpdir(), "ztheme-to-dsh-"));
  const file = join(dir, slug + ".json");
  writeFileSync(
    file,
    JSON.stringify(
      {
        name: slug,
        cssVars: { theme: {}, light: presets[slug].styles.light, dark: presets[slug].styles.dark },
      },
      null,
      2
    ) + "\n",
    "utf8"
  );
  return { dir, file };
}

function convert(slug: string, file: string): Record<string, TokenTable> {
  const out = execFileSync(
    process.execPath,
    [
      CONVERTER,
      file,
      "--print",
      "--no-verify",
      "--id",
      "probe-" + slug,
      "--label",
      "probe-" + slug,
    ],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }
  );
  return JSON.parse(out) as Record<string, TokenTable>;
}

type Row = { key: string; colors: string[]; deltas: number[]; source: "engine" | "spec" };

async function main(): Promise<void> {
  if (valueOf("--fixture")) {
    const slug = valueOf("--fixture") as string;
    if (!presets[slug]) {
      console.error("[audit:to-dsh] 没有这套预设：" + slug);
      process.exit(2);
    }
    console.log(fixtureOf(slug).file);
    return;
  }

  const pluginDir = findPlugin();
  let engine: ReturnType<typeof loadEngine> | null = null;
  if (pluginDir) {
    const themes = (await import(pathToFileURL(join(pluginDir, "themes.mjs")).href)) as {
      THEMES: unknown;
      THEME_IDS: unknown;
    };
    engine = loadEngine(pluginDir, themes);
  } else {
    console.log(
      "[audit:to-dsh] 没找到 dsh-zhuoer-theme：只能看转换器输出的层，派生的 layer-3/4 看不到"
    );
  }

  const rows: Row[] = [];
  let skipped = 0;

  for (const slug of Object.keys(presets)) {
    const { dir, file } = fixtureOf(slug);
    try {
      const spec = convert(slug, file);
      for (const mode of ["light", "dark"] as const) {
        let table: TokenTable = spec[mode] ?? {};
        let source: Row["source"] = "spec";
        if (engine) {
          const sane = engine.sanitizeCustomSpec({ ...spec, light: spec.light, dark: spec.dark });
          if (sane) {
            table = engine.buildCustomTokens(sane, mode);
            source = "engine";
          }
        }
        const chain = CHAIN.filter((k) => table[k]).map((k) => table[k]);
        // 只看「作者写过面层」的主题：三层同值的平铺主题本就不该有链
        if (chain.length < 3) {
          skipped += 1;
          continue;
        }
        const levels = chain.map(hslLightness);
        if (levels.some((l) => l === null)) {
          skipped += 1;
          continue;
        }
        rows.push({
          key: slug + ":" + mode,
          colors: chain,
          deltas: (levels as number[]).slice(1).map((v, i) => v - (levels as number[])[i]),
          source,
        });
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  const used = new Set<string>();
  const mixed: Row[] = [];
  for (const row of rows) {
    const signs = new Set(row.deltas.filter((d) => Math.abs(d) >= FLAT).map((d) => Math.sign(d)));
    if (signs.size > 1) {
      mixed.push(row);
      if (KNOWN[row.key]) used.add(row.key);
    }
  }
  const stale = Object.keys(KNOWN).filter((k) => !used.has(k));
  const unexpected = mixed.filter((r) => !KNOWN[r.key]);

  console.log(
    "[audit:to-dsh] " +
      Object.keys(presets).length +
      " 套、" +
      rows.length +
      " 个有面层链的模式组合（跳过无链 " +
      skipped +
      " 个；" +
      (engine ? "口径：插件派生引擎" : "口径：仅转换器输出") +
      "）"
  );
  for (const row of mixed) {
    const tag = KNOWN[row.key] ? "已知" : "×";
    console.log(
      "  " +
        tag +
        " " +
        row.key +
        "  " +
        row.colors.join(" → ") +
        "  [" +
        row.deltas.map((d) => d.toFixed(3)).join(" / ") +
        "]"
    );
    if (KNOWN[row.key]) console.log("      " + KNOWN[row.key]);
  }
  for (const k of stale) console.log("  ! 失效例外 " + k + "（" + KNOWN[k] + "），可以删掉");

  if (strict || unexpected.length) {
    console.log(
      "[audit:to-dsh] 不通过：" +
        (strict ? "方向混合 " + mixed.length + " 条（--strict）" : unexpected.length + " 条未登记")
    );
    process.exit(1);
  }
  console.log("[audit:to-dsh] 通过：已知 " + mixed.length + " 条方向混合，均已在例外里写明理由");
}

main().catch((e) => {
  console.error("[audit:to-dsh] 失败：" + (e as Error).message);
  process.exit(1);
});
