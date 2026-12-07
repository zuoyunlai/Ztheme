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
  const preset = presets[slug];
  if (!preset) throw new Error("预设缺失：" + slug);
  const dir = mkdtempSync(join(tmpdir(), "ztheme-to-dsh-"));
  const file = join(dir, slug + ".json");
  writeFileSync(
    file,
    JSON.stringify(
      {
        name: slug,
        cssVars: { theme: {}, light: preset.styles.light, dark: preset.styles.dark },
      },
      null,
      2
    ) + "\n",
    "utf8"
  );
  return { dir, file };
}

function convert(slug: string, file: string, extra: string[] = []): Record<string, TokenTable> {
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
      ...extra,
    ],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }
  );
  return JSON.parse(out) as Record<string, TokenTable>;
}

type Row = { key: string; colors: string[]; deltas: number[]; source: "engine" | "spec" };

/**
 * 令牌级渲染对照（--render）：把几套主题转成 DSH 令牌，铺一页「侧栏 + 卡片 + 菜单 + 阶梯条」。
 *
 * 刻意说清边界：这不是 DSH 真机渲染，DOM 是这里画的、颜色是 DSH 实际会拿到的令牌值
 * （插件自己的 buildCustomTokens 算出来的）。真机观感还得装进 DSH 看，但「面层关系是否成立、
 * 卡片与菜单是不是同一族」这类判断，用它就能在不起实例的情况下看清。
 */
function renderHtml(
  slugs: string[],
  tables: { slug: string; light: TokenTable; dark: TokenTable }[]
): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const panel = (slug: string, mode: string, t: TokenTable): string => {
    const vars = Object.entries(t)
      .filter(([k, val]) => k.startsWith("--dsw-") && typeof val === "string")
      .map(([k, val]) => `${k}:${val}`)
      .join(";");
    const v = (k: string) => `var(${k})`;
    const chips = [
      "--dsw-alias-bg-base",
      "--dsw-alias-bg-layer-1",
      "--dsw-alias-bg-layer-2",
      "--dsw-alias-bg-layer-3",
      "--dsw-alias-bg-layer-4",
    ]
      .map((k) => `<div class="chip" style="background:${v(k)}"></div>`)
      .join("");
    // 色值单独一行写：色块本身深浅不一，压在上面的字要么看不见、要么靠混合模式反相后更糊
    const legend = [
      "--dsw-alias-bg-base",
      "--dsw-alias-bg-layer-1",
      "--dsw-alias-bg-layer-2",
      "--dsw-alias-bg-layer-3",
      "--dsw-alias-bg-layer-4",
    ]
      .map((k) => `${k.replace("--dsw-alias-bg-", "")} ${esc(String(t[k] ?? "-"))}`)
      .join(" · ");
    return `<section class="panel" data-mode="${mode}" style="${vars}">
  <div class="side" style="background:${v("--dsw-specific-sidebar-fill")};border-right:1px solid ${v(
    "--dsw-alias-border-l1"
  )}">
    <div class="brand" style="color:${v("--dsw-alias-label-primary")}">${esc(slug)}</div>
    <div class="nav on" style="background:${v("--dsw-specific-sidebar-nav-item-active")};color:${v(
      "--dsw-alias-label-primary"
    )}">会话</div>
    <div class="nav" style="color:${v("--dsw-alias-label-secondary")}">插件</div>
    <div class="nav" style="color:${v("--dsw-alias-label-tertiary")}">记忆系统</div>
  </div>
  <div class="main" style="background:${v("--dsw-alias-bg-base")};color:${v("--dsw-alias-label-primary")}">
    <div class="card" style="background:${v("--dsw-alias-card-fill")};border:1px solid ${v(
      "--dsw-alias-border-l1"
    )}">
      <b>卡片</b> <span class="meta" style="color:${v("--dsw-alias-label-tertiary")}">card-fill ${
        t["--dsw-alias-card-fill"] ?? ""
      }</span>
      <p style="color:${v("--dsw-alias-label-secondary")}">正文压在卡片上，看它和页面是不是两层。</p>
      <code style="background:${v("--dsw-alias-markdown-code-block")};color:${v(
        "--dsw-alias-label-primary"
      )}">npm run audit:to-dsh</code>
      <input value="输入框" style="background:${v("--dsw-specific-input-major")};border:1px solid ${v(
        "--dsw-alias-border-l2"
      )};color:${v("--dsw-alias-label-primary")}"/>
      <button style="background:${v("--dsw-alias-button-primary-fill")};color:${v(
        "--dsw-alias-label-primary-foreground"
      )}">主按钮</button>
    </div>
    <div class="menu" style="background:${v("--dsw-alias-hovercard-bg")};border:1px solid ${v(
      "--dsw-alias-border-l1"
    )};color:${v("--dsw-alias-label-primary")}">
      <div class="item">菜单项一</div>
      <div class="item" style="background:${v("--dsw-alias-interactive-bg-hover")}">悬停项</div>
    </div>
    <div class="ladder">${chips}</div>
    <div class="legend">${esc(legend)}</div>
  </div>
</section>`;
  };

  const body = tables
    .map(
      (t) =>
        `<h2>${esc(t.slug)}</h2><div class="pair">${panel(t.slug, "light", t.light)}${panel(
          t.slug,
          "dark",
          t.dark
        )}</div>`
    )
    .join("\n");

  return `<!doctype html><meta charset="utf-8"><title>ztheme → DSH 面层对照</title>
<style>
  :root { color-scheme: dark; }
  body { margin:0; padding:24px; background:#0e0e10; font:14px/1.6 "Segoe UI",system-ui,sans-serif; }
  h2 { color:#e8e8ea; font-size:16px; margin:26px 0 10px; font-weight:600; }
  .pair { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
  .panel { display:flex; height:330px; border-radius:12px; overflow:hidden; box-shadow:0 1px 3px rgba(0,0,0,.5); }
  .side { width:34%; padding:12px; display:flex; flex-direction:column; gap:6px; }
  .brand { font-weight:600; font-size:15px; margin-bottom:6px; }
  .nav { padding:6px 8px; border-radius:6px; font-size:13px; }
  .main { flex:1; padding:14px; position:relative; display:flex; flex-direction:column; gap:10px; }
  .card { padding:12px; border-radius:10px; display:flex; flex-direction:column; gap:8px; font-size:13px; }
  .card p { margin:0; font-size:12.5px; }
  .card code { padding:3px 6px; border-radius:5px; font-size:12px; }
  .card input { padding:5px 8px; border-radius:6px; font-size:12px; }
  .card button { align-self:flex-start; padding:5px 12px; border:0; border-radius:6px; font-size:12.5px; }
  .meta { font-size:10.5px; }
  .menu { position:absolute; right:16px; top:64px; width:150px; padding:4px; border-radius:8px; font-size:12.5px; box-shadow:0 8px 18px rgba(0,0,0,.35); }
  .item { padding:6px 8px; border-radius:5px; }
  .ladder { display:flex; gap:6px; margin-top:auto; }
  .chip { flex:1; height:44px; border-radius:6px; }
  .legend { font-size:10px; line-height:1.5; opacity:.55; color:currentColor; word-spacing:2px; }
</style>
${body}
<!-- themes: ${slugs.join(", ")} -->`;
}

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

  // 令牌级渲染对照：给几套主题生成一页 HTML（不是 DSH 真机，颜色是插件算出的真实令牌值）
  if (args.includes("--render")) {
    if (!engine) {
      console.error("[audit:to-dsh] --render 需要插件引擎（找不到 dsh-zhuoer-theme）");
      process.exit(2);
    }
    const list = (valueOf("--themes") ?? "modern-minimal,catppuccin,mocha-mousse")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const unknown = list.filter((s) => !presets[s]);
    if (unknown.length) {
      console.error("[audit:to-dsh] 没有这些预设：" + unknown.join(", "));
      process.exit(2);
    }
    const tables: { slug: string; light: TokenTable; dark: TokenTable }[] = [];
    for (const slug of list) {
      const { dir, file } = fixtureOf(slug);
      try {
        const spec = convert(slug, file, ["--tint-white", "--aa-shift"]);
        const sane = engine.sanitizeCustomSpec(spec);
        if (!sane) {
          console.error("[audit:to-dsh] " + slug + " 的 spec 被 sanitize 拒绝，跳过");
          continue;
        }
        tables.push({
          slug,
          light: engine.buildCustomTokens(sane, "light"),
          dark: engine.buildCustomTokens(sane, "dark"),
        });
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
    const out = resolve(valueOf("--out") ?? join(ROOT, ".tmp", "render.html"));
    writeFileSync(out, renderHtml(list, tables), "utf8");
    console.log("[audit:to-dsh] 渲染对照已写入 " + out + "（" + tables.length + " 套）");
    return;
  }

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
        const chain = CHAIN.flatMap((k) => {
          const value = table[k];
          return value ? [value] : [];
        });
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
        const numeric = levels as number[];
        rows.push({
          key: slug + ":" + mode,
          colors: chain,
          deltas: numeric.slice(1).map((v, i) => v - numeric[i]!),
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
