#!/usr/bin/env node
/**
 * ztheme —— 不依赖 shadcn 的主题 CLI。
 *
 * 只做三件事，全部走 HTTP：读索引、看单套、落到本地 CSS。
 * 不用 shadcn CLI、不用 MCP、不需要登录，只要求 Node 18+（用内置 fetch）。
 *
 *   node cli/ztheme.mjs list
 *   node cli/ztheme.mjs show modern-minimal
 *   node cli/ztheme.mjs add modern-minimal [--out ztheme] [--print]
 *   node cli/ztheme.mjs check modern-minimal [--strict]
 *
 * 默认站点取 ZTHEME_BASE 环境变量，否则 http://localhost:3001。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = (process.env.ZTHEME_BASE ?? "http://localhost:3001").replace(/\/$/, "");

const argv = process.argv.slice(2);
const cmd = argv[0];
const positionals = argv.slice(1).filter((a) => !a.startsWith("--"));
const flags = new Set(argv.filter((a) => a.startsWith("--")).map((a) => a.replace(/^--/, "")));
const outDir = (() => {
  const i = argv.indexOf("--out");
  return i >= 0 ? argv[i + 1] : "ztheme";
})();

const die = (msg) => {
  console.error("[ztheme] " + msg);
  process.exit(1);
};

const getJson = async (path) => {
  const res = await fetch(BASE + path);
  if (!res.ok) die("请求失败 " + res.status + "：" + BASE + path);
  return res.json();
};

const TOKENS = [
  "background", "foreground", "card", "card-foreground", "popover", "popover-foreground",
  "primary", "primary-foreground", "secondary", "secondary-foreground",
  "muted", "muted-foreground", "accent", "accent-foreground",
  "destructive", "destructive-foreground", "border", "input", "ring",
  "radius", "font-sans", "font-serif", "font-mono",
];

const block = (selector, vars) => {
  const lines = TOKENS.filter((t) => vars[t] !== undefined && vars[t] !== "")
    .map((t) => "  --" + t + ": " + String(vars[t]) + ";");
  return selector + " {\n" + lines.join("\n") + "\n}";
};

const toCss = (slug, item) => {
  const cssVars = item.cssVars ?? {};
  return [
    "/* ztheme: " + slug + " —— 由 " + BASE + "/r/themes/" + slug + " 生成，勿手改 */",
    block(":root", cssVars.light ?? {}),
    "",
    block(".dark", cssVars.dark ?? {}),
    "",
  ].join("\n");
};

// —— 对比度（校验用，与站点门禁同一套阈值）——
const luminance = (v) => {
  const s = String(v).trim();
  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const lin = (c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : Math.pow((c / 255 + 0.055) / 1.055, 2.4));
    return 0.2126 * lin(parseInt(h.slice(0, 2), 16)) + 0.7152 * lin(parseInt(h.slice(2, 4), 16)) + 0.0722 * lin(parseInt(h.slice(4, 6), 16));
  }
  const ok = s.match(/^oklch\(\s*([\d.]+%?)[ ,]+([\d.]+)[ ,]+([\d.]+)/i);
  if (!ok) return null;
  const L = ok[1].endsWith("%") ? parseFloat(ok[1]) / 100 : parseFloat(ok[1]);
  const C = parseFloat(ok[2]);
  const H = (parseFloat(ok[3]) * Math.PI) / 180;
  const a = C * Math.cos(H), b = C * Math.sin(H);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l3 = l_ ** 3, m3 = m_ ** 3, s3 = s_ ** 3;
  const R = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
  const G = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
  const B = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  return 0.2126 * clamp(R) + 0.7152 * clamp(G) + 0.0722 * clamp(B);
};

const ratio = (fg, bg) => {
  const a = luminance(fg), b = luminance(bg);
  if (a === null || b === null) return null;
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

const main = async () => {
  if (!cmd || cmd === "help" || flags.has("help")) {
    console.log(`ztheme CLI（不依赖 shadcn）
用法：
  ztheme list                       列出全部主题
  ztheme show <slug>                打印单套主题的 JSON
  ztheme add <slug> [--out dir] [--print]
                                    生成 <dir>/<slug>.css（默认 ztheme/），--print 直接输出
  ztheme add <slug> --patch globals.css [--dry-run]
                                    把主题写进 globals.css 的标记块（幂等）；
                                    --dry-run 只报告会改什么，不落盘
  ztheme check <slug> [--strict]    检查亮暗成对与对比度；--strict 时有不达标即 exit 1
环境变量：
  ZTHEME_BASE   站点地址，默认 ${BASE}`);
    return;
  }

  if (cmd === "list") {
    const reg = await getJson("/r/themes/registry.json");
    const items = reg.items ?? [];
    console.log("共 " + items.length + " 套（" + BASE + "）");
    for (const it of items) console.log("  " + it.name);
    return;
  }

  if (cmd === "show") {
    const slug = positionals[0] ?? die("缺少 slug");
    const item = await getJson("/r/themes/" + slug);
    console.log(JSON.stringify(item, null, 2));
    return;
  }

  if (cmd === "add") {
    const slug = positionals[0] ?? die("缺少 slug");
    const item = await getJson("/r/themes/" + slug);
    const css = toCss(slug, item);

    // --patch：把主题包进标记块，幂等；--dry-run 只报不写
    const patchIdx = argv.indexOf("--patch");
    if (patchIdx >= 0) {
      const target = argv[patchIdx + 1];
      if (!target) die("--patch 需要一个 globals.css 路径");
      if (!existsSync(target)) die("文件不存在：" + target);
      const begin = "/* ztheme:begin " + slug + " */";
      const end = "/* ztheme:end " + slug + " */";
      const marker = begin + "\n" + css + end + "\n";
      const raw = readFileSync(target, "utf8");
      const bIdx = raw.indexOf(begin);
      const eIdx = raw.indexOf(end);
      let next;
      let action;
      if (bIdx >= 0 && eIdx > bIdx) {
        next = raw.slice(0, bIdx) + marker + raw.slice(eIdx + end.length + 1);
        action = "replace";
      } else {
        const sep = raw.endsWith("\n") ? "\n" : "\n\n";
        next = raw + sep + marker;
        action = "append";
      }
      const delta = next.length - raw.length;
      if (flags.has("dry-run")) {
        console.log("[dry-run] " + target + " → " + action + " 标记块（" + begin + "），字节变化 " + (delta >= 0 ? "+" : "") + delta);
        console.log("[dry-run] 未写入任何文件");
        return;
      }
      writeFileSync(target, next);
      console.log("已" + (action === "append" ? "追加到" : "替换进") + " " + target + "（标记块 " + slug + "）");
      return;
    }

    if (flags.has("print")) {
      console.log(css);
      return;
    }
    mkdirSync(outDir, { recursive: true });
    const file = join(outDir, slug + ".css");
    writeFileSync(file, css);
    console.log("已写入 " + file);
    console.log("在 globals.css 顶层加一行（注意放在 Tailwind 之后，覆盖优先）：");
    console.log("  @import \"./" + file.replace(/\\/g, "/") + "\";");
    return;
  }

  if (cmd === "check") {
    const slug = positionals[0] ?? die("缺少 slug");
    const item = await getJson("/r/themes/" + slug);
    const light = item.cssVars?.light ?? {};
    const dark = item.cssVars?.dark ?? {};
    const lk = Object.keys(light).sort(), dk = Object.keys(dark).sort();
    const missing = lk.filter((k) => !dk.includes(k));
    const problems = [];
    const pairs = [["background", "foreground", 4.5], ["card", "card-foreground", 4.5], ["primary", "primary-foreground", 3], ["secondary", "secondary-foreground", 3]];
    for (const [mode, vars] of [["light", light], ["dark", dark]]) {
      for (const [fg, bg, min] of pairs) {
        const r = ratio(vars[fg], vars[bg]);
        if (r !== null && r < min) problems.push(mode + " " + fg + "/" + bg + "=" + r.toFixed(2) + " < " + min);
      }
    }
    console.log(slug + "：" + (missing.length ? "dark 缺 " + missing.length + " 个键" : "亮暗键集一致"));
    if (problems.length) {
      console.log("对比度不达标 " + problems.length + " 条：");
      for (const p of problems) console.log("  · " + p);
    } else {
      console.log("对比度全部达标");
    }
    if (flags.has("strict") && (problems.length || missing.length)) process.exit(1);
    return;
  }

  die("未知命令 " + cmd + "（用 --help 看用法）");
};

main().catch((e) => die(String(e?.message ?? e)));
