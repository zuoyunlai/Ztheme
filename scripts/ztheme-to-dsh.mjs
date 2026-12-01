#!/usr/bin/env node
/**
 * ztheme → dsh-zhuoer-theme 转换器（L1 通道的通用形态）
 *
 *   node ztheme-to-dsh.mjs <slug | http(s) URL | 本地 json> [选项]
 *
 * 选项
 *   --base <id>      指定 base 主题（内置 12 套之一）；省略则按亮/暗底色自动挑最近的
 *   --id <slug>      自定义主题 id（^[a-z][a-z0-9-]{0,31}$）；省略则由来源 id 派生
 *   --label <name>   面板里显示的名字；省略用主题自带的 name
 *   --plain          只出 8 个锚点，不覆盖 bg-layer-1/2 / bg-overlay（默认覆盖，保面层身份）
 *   --out <dir>      输出目录（默认 .tmp/ztheme-to-dsh，已 gitignore）
 *   --print          只打印，不落盘
 *   --no-verify      跳过插件派生引擎校验（没有装插件时用）
 *   --plugin <dir>   dsh-zhuoer-theme 仓库/安装目录（默认自动探测）
 *   --apply          写进运行实例的偏好镜像（下次启动生效），打印回滚命令
 *   --profile <name> 指定写哪个 profile（默认按 pref.json 最近修改时间猜，会打印候选）
 *   --on-color=safe  彩底文字交给插件按对比度挑黑白；默认跟作者的 primary-foreground
 *   --aa-shift       作者的白字压不住底色时，把品牌色挪到刚好 4.5:1（保住白字、挪底色）
 *   --tint-white     纯白底混入 3% 品牌色相（只动底色，卡片保持原样，白卡才有向上的空间）
 *
 * 用法：npm run theme:to-dsh -- <slug | URL | 本地 json> [选项]
 *   尖括号是占位符，真跑要换成具体值（如 `soft-pop`）。PowerShell 把 < > 当保留符号，
 *   写成 `npm run theme:to-dsh -- soft-pop --apply --profile desktop` 即可。
 *
 * 退出码：0 全部通过 / 1 校验有 FAIL / 2 参数或抓取失败
 *
 * 口径：ztheme 出锚点，其余 220+ token 交给插件派生（文字地板、深度阶梯、暗部饱和封顶都在那边），
 * 不做整包覆盖。值统一转 6 位 hex——插件的 sanitizeCustomSpec 只收 #rrggbb。
 * 面层的关系口径与 data/surface-ladder.json 是同一套规则（仓库里用 oklab，这里用 HSL，
 * 因为插件阶梯是 HSL 加法，判据必须与被判对象同单位），详见 docs/specs/ztheme-surface-ladder.md §10。
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const valueOf = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
// 更稳的位置参数解析：跳过所有 --x 及其值
const VAL_FLAGS = new Set([
  "--base",
  "--id",
  "--label",
  "--out",
  "--plugin",
  "--profile",
  "--on-color",
]);
const positionalArgs = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (VAL_FLAGS.has(a)) {
    i++;
    continue;
  }
  if (a.startsWith("--")) continue;
  positionalArgs.push(a);
}

const die = (msg, code = 2) => {
  console.error("[ztheme-to-dsh] " + msg);
  process.exit(code);
};

const SITE = process.env.ZTHEME_BASE || "http://localhost:3001";

// ---------- 颜色 ----------
function oklchToHex(str) {
  const s = String(str).trim();
  if (/^#[0-9a-f]{3}$/i.test(s))
    return (
      "#" +
      s
        .slice(1)
        .split("")
        .map((c) => c + c)
        .join("")
        .toLowerCase()
    );
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  const m = s.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/i);
  if (!m) throw new Error("无法解析颜色：" + s);
  const L = parseFloat(m[1]) / (m[2] === "%" ? 100 : 1);
  const C = parseFloat(m[3]);
  const h = (parseFloat(m[4]) * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l3 = l_ ** 3,
    m3 = m_ ** 3,
    s3 = s_ ** 3;
  const lin = [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ];
  const enc = (x) => {
    x = Math.max(0, Math.min(1, x));
    return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  };
  return (
    "#" +
    lin
      .map((v) =>
        Math.round(enc(v) * 255)
          .toString(16)
          .padStart(2, "0")
      )
      .join("")
  );
}

function srgbToLab(hex) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  const [r, g, b] = ch;
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const labDist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// ---------- 映射表 ----------
// 前 5 个是「有直接对应」的锚点；后 3 个（次色/警告/成功）在 shadcn 里没有语义位，
// 只能从主题自己的色板里按色相挑，挑不到就**不写**，让它回落 base 主题的值。
const DIRECT_MAP = [
  ["--dsw-alias-bg-base", "background", "底色"],
  ["--dsw-alias-label-primary", "foreground", "文字"],
  ["--dsw-alias-border-l1", "border", "边框"],
  ["--dsw-alias-brand-primary", "primary", "品牌主色"],
  ["--dsw-alias-state-error-primary", "destructive", "危险"],
  // 彩底文字：插件会用 ensureReadableOn 按对比度在黑白里二选一，而它的写入发生在我们
  // 的覆盖之前——不写这一档，作者要的白字会被换成黑字（现代极简的蓝按钮就是这么变黑的）。
  ["--dsw-alias-label-primary-foreground", "primary-foreground", "彩底文字"],
  ["--dsw-alias-label-on-color", "primary-foreground", "彩底文字（通用）"],
];
const SURFACE_MAP = [
  ["--dsw-alias-bg-layer-1", "card"],
  ["--dsw-alias-bg-layer-2", "popover"],
  ["--dsw-alias-bg-overlay", "popover"],
];
/**
 * DSH 的卡片画的是 card-fill 这一族，不是 bg-layer-1。只映射 layer 的话，
 * 转过来的主题卡片会退回 base 主题的卡片色（soft-pop 深色 card-fill #0e0e0e，
 * 而 layer-1 是 #1a212b），菜单对了、卡片却是别人的。
 * 这几档统一跟作者的 card 走；hover 按内置主题的惯例比卡片亮一档。
 */
const CARD_FILL_ANCHORS = [
  "--dsw-alias-card-fill",
  "--dsw-alias-card-tile-fill",
  "--dsw-alias-settings-card-fill",
  "--dsw-alias-onboarding-card-fill",
];
// 次色/警告/成功：候选按优先级，先看语义位，再看 chart 色阶
const ACCENT_CANDIDATES = [
  "secondary",
  "accent",
  "chart-2",
  "chart-3",
  "chart-1",
  "chart-4",
  "chart-5",
];
const WARN_CANDIDATES = ["chart-4", "chart-5", "chart-3", "chart-2", "chart-1"];
const SUCCESS_CANDIDATES = ["chart-5", "chart-2", "chart-3", "chart-4"];
const FONTS = new Set([
  "Geist",
  "Space Grotesk",
  "DM Sans",
  "IBM Plex Sans",
  "Atkinson Hyperlegible Next",
  "Instrument Sans",
  "Inter",
  "Manrope",
  "JetBrains Mono",
  "Geist Mono",
  "Fira Code",
  "Lora",
  "Fraunces",
  "Source Serif 4",
]);

function hslOf(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255,
    g = ((n >> 8) & 255) / 255,
    b = (n & 255) / 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return [h, s, l];
}

/** 有彩色的强调色：饱和度够、不是纯明暗面 */
const isChromatic = (hex, minSat = 0.35) => {
  const [, s, l] = hslOf(hex);
  return s >= minSat && l >= 0.2 && l <= 0.9;
};

/** 相对亮度（WCAG）：对比度计算与「字亮还是暗」的判断都用它。 */
function luminance(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return null;
  const n = parseInt(hex.slice(1), 16);
  const lin = (v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

/** WCAG 对比度；任一颜色非法返回 null（不当作 0，也不当作达标）。 */
function contrastHex(a, b) {
  const [la, lb] = [luminance(a), luminance(b)];
  if (la === null || lb === null) return null;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** hsl → #rrggbb。层序修补要用它：阶梯按 HSL 明度加法，往返必须同单位。 */
function hslHex(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0,
    g = 0,
    b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const enc = (v) =>
    Math.max(0, Math.min(255, Math.round((v + m) * 255)))
      .toString(16)
      .padStart(2, "0");
  return "#" + enc(r) + enc(g) + enc(b);
}

/**
 * 面层关系口径。数值与插件 src/12-theme-derive.js 的 DEPTH_LADDER 对齐
 * （深浅依次 +4/+8/+12/+16 个百分点 HSL 明度，封顶 0.62），
 * 同一套规则在 ztheme 仓里以 oklab 明度表述，见 data/surface-ladder.json。
 * 容差也用 HSL 单位：阶梯是 HSL 加法，拿 oklab 阈值来比会两套尺子打架。
 */
const DARK_LADDER = {
  "--dsw-alias-bg-layer-1": 0.04,
  "--dsw-alias-bg-layer-2": 0.08,
  "--dsw-alias-bg-layer-3": 0.12,
  "--dsw-alias-bg-layer-4": 0.16,
};
const LADDER_TOL = 0.02;

/**
 * 阶梯档位（HSL 明度增量）：深色用插件的 DEPTH_LADDER，浅色用镜像的一套。
 * 浅色比深色收得更紧——浅色底本身离纯白近，档位一大就压成灰。
 */
const LADDER_STEPS = {
  dark: [
    ["--dsw-alias-bg-layer-2", 0.04],
    ["--dsw-alias-bg-layer-3", 0.08],
    ["--dsw-alias-bg-layer-4", 0.12],
    ["--dsw-alias-bg-overlay", 0.1],
  ],
  light: [
    ["--dsw-alias-bg-layer-2", 0.03],
    ["--dsw-alias-bg-layer-3", 0.06],
    ["--dsw-alias-bg-layer-4", 0.09],
    ["--dsw-alias-bg-overlay", 0.075],
  ],
};

/**
 * 同向修补：一条面层链只允许一个方向。
 *
 * 方向不预设成「加深」，而是取自这套主题自己写过的面——深色里卡片必然更亮
 * （契约的 dark-sunken 会拦），浅色里亮与暗都合法。
 *
 * 两条边界：
 *  - 浅色下作者写过的面一律不动，派生层从它后面继续；深色相反——浮层沉到卡片之下是缺陷，
 *    全部从底色重铺。catppuccin 的灰浮层、starry-night 的米色浮层因此能原样保留。
 *  - 逐级按「前一个面」推进，而不是从卡片一次性加档：中间某层被作者写得很高时
 *    （catppuccin 深色浮层比卡片高 0.15），从卡片算会把后面的层压到它下面。
 *
 * 平铺主题（卡片与底同值）没有一级面，但作者可能写了浮层——先把一级面补在底色与浮层之间，
 * 否则会出现「派生的一级面沉、浮层却浮着」。
 */
function repairStack(out, scheme, bgHex, authored, rows, decisions) {
  const L1 = "--dsw-alias-bg-layer-1";
  const L2 = "--dsw-alias-bg-layer-2";
  const bgH = bgHex ? hslOf(bgHex)[2] : null;
  if (bgH === null) return;

  const l1Hex = out[L1];
  const l2Hex = out[L2];
  const honored = scheme === "light" ? authored : new Set();
  const order = LADDER_STEPS[scheme];
  const step1 = scheme === "dark" ? DARK_LADDER[L1] : 0.03;
  const HI = scheme === "dark" ? 0.62 : 0.985;
  const LO = scheme === "dark" ? 0 : 0.5;

  // 两个面都没有就是平铺主题（卡片与浮层都跟底同值），没有链可修
  if (!l1Hex && !l2Hex) return;

  const level = (hex) => (hex ? hslOf(hex)[2] : null);

  // 方向：卡片优先，没有卡片就用浮层相对底色的朝向；深色恒定向上
  let dir = 0;
  for (const hex of [l1Hex, l2Hex]) {
    const d = level(hex);
    if (d === null || Math.abs(d - bgH) <= 0.005) continue;
    dir = d > bgH ? 1 : -1;
    break;
  }
  if (!dir) {
    if (scheme === "dark" && l2Hex) dir = 1;
    else {
      decisions.push(scheme + "：面层与底色同值，按平铺保留，不做修补");
      return;
    }
  }

  // 下一档：沿方向推进，但不许越过上一级（贴到上限/下限就持平，不能回头）
  const nextLevel = (prev, step) =>
    dir > 0
      ? prev >= HI
        ? prev
        : Math.min(prev + step, HI)
      : prev <= LO
        ? prev
        : Math.max(prev - step, LO);

  // 参考色取「作者写过的面里饱和度最高的那个」：白卡的 s 接近 0，拿它调色会把
  // 修补层做成中性灰，把主题的色相丢掉（catppuccin 的蓝灰浮层就是这么变灰的）。
  const satOf = (hex) => (hex ? hslOf(hex)[1] : -1);
  const refHex = [l1Hex, l2Hex, bgHex].filter(Boolean).sort((a, b) => satOf(b) - satOf(a))[0];
  const [rh, rs] = hslOf(refHex);

  const write = (anchor, target, curHex, why) => {
    const hex = hslHex(rh, rs, target);
    if (hex === curHex) return false;
    out[anchor] = hex;
    rows.push({
      scheme,
      kind: "surface-fix",
      anchor,
      label: "层序修补（" + (dir > 0 ? "提亮" : "压暗") + "方向）",
      from: curHex ? "重算" : "派生值待顶替",
      raw: curHex || "",
      hex,
    });
    decisions.push(
      scheme +
        "：沿" +
        (dir > 0 ? "提亮" : "压暗") +
        "方向修补 " +
        anchor +
        " 到 " +
        hex +
        "（" +
        why +
        "）"
    );
    return true;
  };

  let prev;
  if (!l1Hex) {
    // 没有一级面：深色下派生给的一级面本来就在底色之上，从底色起算即可；
    // 浅色下派生的一级面往往比底还暗（插件按逐级压暗铺），得先补出来，
    // 否则会「派生的一级面沉、作者写的浮层却浮着」。
    prev = bgH;
    if (scheme === "light" && honored.has(L2)) {
      const target = nextLevel(prev, step1);
      if (write(L1, target, undefined, "卡片与底色同值，先把一级面补在底色与浮层之间"))
        prev = target;
    }
  } else {
    prev = level(l1Hex);
  }

  for (const [anchor, step] of order) {
    const curHex = out[anchor];
    const cur = level(curHex);

    // 浅色下作者写过的面：不动，但方向跟着它走（接住作者最后一段朝向）
    if (cur !== null && honored.has(anchor)) {
      const d = cur - prev;
      if (Math.abs(d) > 0.005) dir = d > 0 ? 1 : -1;
      prev = cur;
      continue;
    }

    const target = nextLevel(prev, step);
    if (cur !== null && (cur - target) * dir >= 0) {
      prev = cur;
      continue;
    }
    if (write(anchor, target, curHex, "上一级在 " + prev.toFixed(3) + "，不同向就会对台"))
      prev = target;
  }
}

function pickFrom(table, candidates, accept) {
  for (const key of candidates) {
    const raw = table[key];
    if (!raw) continue;
    const hex = oklchToHex(raw);
    if (accept(hex)) return { key, hex };
  }
  return null;
}

// ---------- 定位插件（用于 derive 校验与内置 base 清单） ----------
function findPlugin() {
  const explicit = valueOf("--plugin");
  if (explicit) return existsSync(join(explicit, "themes.mjs")) ? resolve(explicit) : null;
  const home = process.env.USERPROFILE || process.env.HOME || "";
  const candidates = [];
  for (const base of [join(home, ".dsh", "profiles"), join(home, ".dsh")]) {
    if (!existsSync(base)) continue;
    try {
      for (const name of readdirSync(base)) {
        candidates.push(join(base, name, "node_modules", "dsh-zhuoer-theme"));
        candidates.push(join(base, name, "dsh-zhuoer-theme"));
      }
    } catch {
      /* ignore */
    }
  }
  candidates.push(join(home, ".dsh", "profiles", "desktop", "node_modules", "dsh-zhuoer-theme"));
  for (const c of candidates) if (existsSync(join(c, "themes.mjs"))) return c;
  return null;
}

// ---------- 取主题 ----------
async function loadItem(src) {
  if (existsSync(src)) {
    const j = JSON.parse(readFileSync(src, "utf8"));
    return { item: j, from: "file:" + resolve(src) };
  }
  const url = /^https?:\/\//.test(src)
    ? src.replace(/\/themes\/([^/?#]+).*$/, "/r/themes/$1")
    : new URL("/r/themes/" + src, SITE).href;
  let res = null;
  try {
    res = await fetch(url);
  } catch {
    res = null;
  }
  if (res && res.ok) return { item: await res.json(), from: url };

  // 站点没起或抓不到时退回仓内预设：离线也能跑 `-- soft-pop`，不用先开 dev server
  if (!/^https?:\/\//.test(src) && /^[a-z0-9-]+$/.test(src)) {
    const local = localPreset(src);
    if (local) {
      console.error(
        "[ztheme-to-dsh] 抓不到 " + url + "，改用仓内预设 " + src + "（utils/theme-presets.ts）"
      );
      return { item: local, from: "local:" + src };
    }
  }
  die(
    "抓取失败 " +
      url +
      " → HTTP " +
      (res ? res.status : "连接失败") +
      "；站点没起时可只给预设 slug 走仓内副本",
    2
  );
}

/**
 * 从 utils/theme-presets.ts 里抠一套预设，形状与 /r/themes/<slug> 的 cssVars 一致。
 * 刻意手写解析而不用 tsx 动态 import：本脚本要能被裸 node 直接跑，不额外挂 loader。
 */
function localPreset(slug) {
  const file = join(here, "..", "utils", "theme-presets.ts");
  if (!existsSync(file)) return null;
  const src = readFileSync(file, "utf8");
  const block = src.slice(
    src.indexOf("const RAW_PRESETS"),
    src.indexOf("export const defaultPresets")
  );
  const marks = [...block.matchAll(/^ {2}"?([a-z0-9-]+)"?: \{/gm)].map((m) => ({
    slug: m[1],
    at: m.index,
  }));
  const at = marks.findIndex((m) => m.slug === slug);
  if (at < 0) return null;
  const chunk = block.slice(marks[at].at, at + 1 < marks.length ? marks[at + 1].at : block.length);
  const li = chunk.indexOf("light: {");
  const di = chunk.indexOf("dark: {");
  if (li < 0 || di < 0) return null;
  const parse = (s) => {
    const out = {};
    const re = /^ {8}"?([a-z0-9-]+)"?: "([^"]+)",?$/gm;
    let m;
    while ((m = re.exec(s))) out[m[1]] = m[2];
    return out;
  };
  return {
    name: slug,
    cssVars: { theme: {}, light: parse(chunk.slice(li, di)), dark: parse(chunk.slice(di)) },
  };
}

// ---------- 主流程 ----------
const src = positionalArgs[0];
if (!src)
  die(
    "用法：node ztheme-to-dsh.mjs <slug | http(s) URL | 本地 json> [--base miami] [--id my-theme]"
  );

const { item, from } = await loadItem(src);
// 兼容三种输入：registry item（cssVars）、裸 styles（light/dark）、{styles:{light,dark}}
const vars = item.cssVars || item.styles || item;
if (!vars.light || !vars.dark) die("输入里找不到 light/dark 令牌表", 2);
const themeBlock = vars.theme || {};

const pluginDir = flag("--no-verify") ? null : findPlugin();
let THEMES = null,
  THEME_IDS = null;
if (pluginDir) {
  const mod = await import(pathToFileURL(join(pluginDir, "themes.mjs")).href);
  THEMES = mod.THEMES;
  THEME_IDS = mod.THEME_IDS;
}

// base：显式 → 最近底色 → miami
function pickBase() {
  const explicit = valueOf("--base");
  if (explicit) {
    if (THEME_IDS && !THEME_IDS.includes(explicit))
      die("base 不在内置清单里：" + explicit + "（可选 " + THEME_IDS.join(", ") + "）");
    return explicit;
  }
  if (!THEMES) return "miami";
  const want = ["light", "dark"].map((k) => srgbToLab(oklchToHex(vars[k].background)));
  let best = null;
  for (const id of THEME_IDS) {
    const t = THEMES[id];
    const got = ["light", "dark"].map((k) =>
      srgbToLab(String(t[k]["--dsw-alias-bg-base"]).toLowerCase())
    );
    const d = labDist(want[0], got[0]) + labDist(want[1], got[1]);
    if (!best || d < best.d) best = { id, d };
  }
  return best.id;
}

function buildScheme(scheme, withSurfaces) {
  const table = vars[scheme] || {};
  const out = {};
  const rows = [];
  const decisions = [];
  const used = new Set();

  // 彩底文字默认跟作者；要 AA 优先就 --on-color=safe（也认 --on-color safe），让插件自己挑黑白
  const onColorArg =
    argv.find((a) => a.startsWith("--on-color="))?.split("=")[1] ?? valueOf("--on-color");
  const onColorAuthor = onColorArg !== "safe";
  for (const [anchor, key, label] of DIRECT_MAP) {
    if (!onColorAuthor && key === "primary-foreground") continue;
    const raw = table[key];
    if (!raw) continue;
    out[anchor] = oklchToHex(raw);
    used.add(key);
    rows.push({ scheme, kind: "anchor", anchor, label, from: key, raw, hex: out[anchor] });
  }

  // 次色：要一个「真的有色、且与主色可区分」的强调色。
  // shadcn 的 secondary 通常是灰面（#f3f4f6），chart 有时是单色阶（全蓝），
  // 两种都搬不过去：一个会变成灰，一个会和主色同色。所以既要判饱和度，也要判色相差。
  const primaryHex = out["--dsw-alias-brand-primary"];
  const primaryHue = primaryHex ? hslOf(primaryHex)[0] : null;
  const accent = pickFrom(table, ACCENT_CANDIDATES, (h) => {
    if (!isChromatic(h, 0.35)) return false;
    if (primaryHue == null) return true;
    const d = Math.abs(hslOf(h)[0] - primaryHue);
    return Math.min(d, 360 - d) >= 25;
  });
  if (accent) {
    out["--dsw-alias-trajectory-accent"] = accent.hex;
    used.add(accent.key);
    rows.push({
      scheme,
      kind: "infer",
      anchor: "--dsw-alias-trajectory-accent",
      label: "品牌次色（推断）",
      from: accent.key,
      hex: accent.hex,
    });
  } else {
    decisions.push(scheme + "：次色无够彩候选（secondary/accent 都是灰面），回落 base");
  }

  // 警告：色相落在琥珀/橙区间才认，蓝色 chart 不能当警告
  const warn = pickFrom(table, WARN_CANDIDATES, (h) => {
    const [hu, s, l] = hslOf(h);
    return s >= 0.35 && l >= 0.35 && l <= 0.88 && hu >= 18 && hu <= 75;
  });
  if (warn) {
    out["--dsw-alias-state-warn-primary"] = warn.hex;
    used.add(warn.key);
    rows.push({
      scheme,
      kind: "infer",
      anchor: "--dsw-alias-state-warn-primary",
      label: "警告（推断：琥珀区间）",
      from: warn.key,
      hex: warn.hex,
    });
  } else {
    decisions.push(scheme + "：没有琥珀/橙色候选，警告回落 base");
  }

  // 成功：色相落在绿→青区间才认
  const success = pickFrom(table, SUCCESS_CANDIDATES, (h) => {
    const [hu, s, l] = hslOf(h);
    return s >= 0.28 && l >= 0.3 && l <= 0.88 && hu >= 110 && hu <= 205;
  });
  if (success) {
    out["--dsw-alias-state-success-primary"] = success.hex;
    used.add(success.key);
    rows.push({
      scheme,
      kind: "infer",
      anchor: "--dsw-alias-state-success-primary",
      label: "成功（推断：绿/青区间）",
      from: success.key,
      hex: success.hex,
    });
  } else {
    decisions.push(scheme + "：没有绿/青候选，成功回落 base");
  }

  // 面层（关系口径）：
  //  - 与底色完全同色 → 不覆盖（否则卡片和底融为一体，不如让派生按深度给一档差）
  //  - 二级面与一级面同色 → 不覆盖二级（否则「卡片/浮层」两级塌成一级，抬升关系没了）
  //  - 深色下与阶梯目标差在容差内 → 不覆盖（这一档交给派生，绝对值没必要抢位置）
  //  - 覆盖值高出其后阶梯 → 顺手把后面的层抬上去（否则卡片比更深的层还亮，层序当场倒置）
  //  - 浮层照抄二级面（shadcn 的 popover 就是浮层）
  if (withSurfaces) {
    const bgHex = out["--dsw-alias-bg-base"];
    const bgH = bgHex ? hslOf(bgHex)[2] : null;
    const layer1Hex = table.card ? oklchToHex(table.card) : null;
    /** 记下哪些面来自作者（ztheme 有值），浅色修补时不动它们。 */
    const authored = new Set();
    for (const [anchor, key] of SURFACE_MAP) {
      const raw = table[key];
      if (!raw) continue;
      const hex = oklchToHex(raw);
      if (bgHex && hex === bgHex) {
        decisions.push(scheme + "：跳过 " + anchor + "（" + key + " 与底色同为 " + hex + "）");
        continue;
      }
      if (anchor === "--dsw-alias-bg-layer-2" && layer1Hex && hex === layer1Hex) {
        decisions.push(
          scheme + "：跳过 " + anchor + "（与一级面同为 " + hex + "，两级会塌成一级）"
        );
        continue;
      }
      if (scheme === "dark" && bgH !== null) {
        const target = Math.min(0.62, bgH + DARK_LADDER[anchor]);
        const got = hslOf(hex)[2];
        if (Math.abs(got - target) <= LADDER_TOL) {
          decisions.push(
            scheme +
              "：跳过 " +
              anchor +
              "（" +
              hex +
              " 与阶梯目标 " +
              target.toFixed(3) +
              " 只差 " +
              (got - target).toFixed(3) +
              "，这一档交给派生）"
          );
          continue;
        }
      }
      const prev = out[anchor];
      if (prev && prev === hex) {
        used.add(key);
        continue;
      }
      out[anchor] = hex;
      authored.add(anchor);
      used.add(key);
      rows.push({
        scheme,
        kind: "surface",
        anchor,
        label: "面层（可选覆盖）",
        from: key,
        raw,
        hex,
      });
    }

    repairStack(out, scheme, bgHex, authored, rows, decisions);

    // 卡片族：跟作者的 card 走（不是 layer-1——平铺主题会补出一级面，卡片却应该保持平铺）
    const cardHex = table.card ? oklchToHex(table.card) : null;
    if (cardHex) {
      for (const anchor of CARD_FILL_ANCHORS) {
        if (out[anchor] === cardHex) continue;
        out[anchor] = cardHex;
        rows.push({
          scheme,
          kind: "card",
          anchor,
          label: "卡片族（跟随 card）",
          from: "card",
          raw: table.card,
          hex: cardHex,
        });
      }
      // hover：内置主题里恒比卡片亮一档，深色也是（卡片越靠近底色，悬停越要浮起来）
      const [ch, cs, cl] = hslOf(cardHex);
      const hover = hslHex(ch, cs, Math.min(0.9, cl + 0.05));
      if (out["--dsw-alias-card-fill-hover"] !== hover) {
        out["--dsw-alias-card-fill-hover"] = hover;
        rows.push({
          scheme,
          kind: "card",
          anchor: "--dsw-alias-card-fill-hover",
          label: "卡片悬停（卡片 +5%）",
          from: "card",
          raw: table.card,
          hex: hover,
        });
      }
      decisions.push(scheme + "：卡片族对齐作者 card " + cardHex + "（含 hover " + hover + "）");
    }
  }

  return { table: out, rows, decisions, used };
}

const base = pickBase();
const withSurfaces = !flag("--plain");
const light = buildScheme("light", withSurfaces);
const dark = buildScheme("dark", withSurfaces);
const decisions = [...light.decisions, ...dark.decisions];

const stack = String(themeBlock["font-sans"] || "");
const firstFont = stack
  .split(",")[0]
  .trim()
  .replace(/^['"]|['"]$/g, "");
const font = FONTS.has(firstFont) ? firstFont : "Inter";

const radiusRaw = String(themeBlock.radius || "0.625rem");
const rm = radiusRaw.match(/^([\d.]+)rem$/);
const radiusPx = rm ? parseFloat(rm[1]) * 16 : 10;
const radiusScale = Math.round((radiusPx / 16) * 100) / 100;

const id =
  valueOf("--id") ||
  "ztheme-" +
    createHash("sha256")
      .update(String(from) + (item.name || ""))
      .digest("hex")
      .slice(0, 8);

const spec = {
  id,
  label: valueOf("--label") || item.name || id,
  base,
  light: light.table,
  dark: dark.table,
  font: { body: font, chat: font },
  radiusScale,
  autoDark: false,
};

const usedKeys = new Set([...light.used, ...dark.used]);
const dropped = Object.keys(vars.light || {}).filter((k) => !usedKeys.has(k));

/**
 * 彩底文字的 AA 位移（--aa-shift）：插件的 applyTokens 最后会跑一次 ensureReadableOn，
 * 只要彩底上的字低于 4.5:1 就把它换成黑白里更稳的一侧——所以「白字压浅蓝」这种作者原样
 * 在 DSH 里留不住。想保住作者的彩底文字，只能反过来把底色挪到够 4.5 的位置。
 * 这里沿 HSL 明度二分，找到刚好达标的底色；改不动（到端点还不够）就原样保留并记录。
 */
function aaShiftScheme(table, scheme, decisions) {
  const onHex =
    table["--dsw-alias-label-primary-foreground"] || table["--dsw-alias-label-on-color"];
  const brandHex = table["--dsw-alias-brand-primary"];
  if (!onHex || !brandHex) return;
  const ratio = contrastHex(brandHex, onHex);
  if (ratio === null || ratio >= 4.5) return;

  const [h, s, l] = hslOf(brandHex);
  const darken = luminance(onHex) > 0.35; // 字亮就压暗底色，字暗就提亮
  let best = null;
  for (let i = 1; i <= 60; i++) {
    const step = i / 100;
    const cand = hslHex(h, s, Math.max(0, Math.min(1, l + (darken ? -step : step))));
    const r = contrastHex(cand, onHex);
    if (r !== null && r >= 4.5) {
      best = { hex: cand, ratio: r };
      break;
    }
  }
  if (!best) {
    decisions.push(
      scheme +
        "：底色挪不到 4.5（" +
        brandHex +
        " 对 " +
        onHex +
        " " +
        ratio.toFixed(2) +
        ":1），保留原样"
    );
    return;
  }
  table["--dsw-alias-brand-primary"] = best.hex;
  table["--dsw-alias-brand-primary-invert"] = best.hex;
  table["--dsw-alias-brand-text"] = best.hex;
  table["--dsw-alias-link"] = best.hex;
  decisions.push(
    scheme +
      "：品牌色 " +
      brandHex +
      " → " +
      best.hex +
      "（" +
      onHex +
      " 的对比 " +
      ratio.toFixed(2) +
      " → " +
      best.ratio.toFixed(2) +
      ":1，为了保住作者的彩底文字）"
  );
}

if (argv.includes("--aa-shift")) {
  aaShiftScheme(spec.light, "light", decisions);
  aaShiftScheme(spec.dark, "dark", decisions);
}

/**
 * 纯白底染色（--tint-white）：只动底色，不动卡片。
 *
 * 为什么只染色底色：纯白在亮度顶端，卡片再白也没有向上的空间，于是「卡片浮起来」只能
 * 靠边框（modern-minimal 浅色就是这样）。把底色压到 98.5% 明度、带上 3% 品牌色相后，
 * 白卡自然比页面亮一档，既保住作者的卡片色，又多出一点层次。
 * 门禁不管这件事——「不许纯白」在仓里只是 AI 生成提示，不是可判条件。
 */
function tintPureWhiteScheme(table, scheme, decisions) {
  const bg = table["--dsw-alias-bg-base"];
  if (typeof bg !== "string" || !/^#[0-9a-f]{6}$/i.test(bg)) return;
  // 纯白与近白（#fafafa 这一类）一起处理：它们同样没有品牌色相、同样贴着亮度顶端，
  // 只认 #ffffff 会把 13 套浅色底里的一大半漏掉。
  const n0 = parseInt(bg.slice(1), 16);
  const ch0 = [(n0 >> 16) & 255, (n0 >> 8) & 255, n0 & 255];
  if (Math.min(...ch0) < 250) return;
  const brand = table["--dsw-alias-brand-primary"];
  if (!/^#[0-9a-f]{6}$/i.test(brand || "")) return;

  // 直接按通道混 3% 品牌色：HSL 在明度 0.985 处给的饱和度会被 8 位取整吃掉（算出 #fbfbfb，
  // 看不出色相）；线性混合才能得到 #f9fbff 这种「带一丝蓝的白」。
  const mix = (a, b) => Math.round(a * 0.97 + b * 0.03);
  const n = parseInt(brand.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  // 与「当前底色」混合，而不是与纯白混合：近白底色本来就比纯白暗，直接换成混白会把它提亮
  const tinted =
    "#" +
    [mix(ch0[0], ch[0]), mix(ch0[1], ch[1]), mix(ch0[2], ch[2])]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("");
  if (tinted === bg.toLowerCase()) return;

  table["--dsw-alias-bg-base"] = tinted;
  decisions.push(
    scheme + "：白底 " + bg + " → " + tinted + "（混入 3% 品牌色相，给白卡留出向上的空间）"
  );
}

if (argv.includes("--tint-white")) {
  tintPureWhiteScheme(spec.light, "light", decisions);
  tintPureWhiteScheme(spec.dark, "dark", decisions);
}

// ---------- 用插件自己的派生引擎校验 ----------
let verify = null;
if (pluginDir) {
  verify = await runVerify(spec, pluginDir, THEMES, THEME_IDS);
} else if (!flag("--no-verify")) {
  console.error(
    "[ztheme-to-dsh] 没找到 dsh-zhuoer-theme，跳过派生校验（可用 --plugin <dir> 指定）"
  );
}

// ---------- 输出 ----------
// 默认落到仓内 .tmp（已 gitignore）：转换结果是给人复制进 DSH 的中间物，不进版本库
const outDir = resolve(valueOf("--out") || join(here, "..", ".tmp", "ztheme-to-dsh"));
const text = JSON.stringify(spec, null, 2) + "\n";
if (!flag("--print")) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, spec.id + ".json"), text, "utf8");
  writeFileSync(
    join(outDir, spec.id + ".report.json"),
    JSON.stringify(
      {
        source: from,
        name: item.name || null,
        base,
        radius: { raw: radiusRaw, px: radiusPx, radiusScale },
        font: { raw: stack, picked: font, whitelisted: FONTS.has(firstFont) },
        decisions,
        dropped,
        anchors: [...light.rows, ...dark.rows],
        verify,
      },
      null,
      2
    ) + "\n",
    "utf8"
  );
}
process.stdout.write(text);

if (verify) {
  const fails = verify.checks.filter((c) => !c.pass);
  console.error(
    "\n[ztheme-to-dsh] 派生校验：" +
      (verify.checks.length - fails.length) +
      "/" +
      verify.checks.length +
      " 通过"
  );
  console.error(
    "  浅色 " +
      verify.light.tokens +
      " tokens，文字最差 " +
      verify.light.worst.ratio +
      ":1（" +
      verify.light.worst.token +
      "）"
  );
  console.error(
    "  深色 " +
      verify.dark.tokens +
      " tokens，文字最差 " +
      verify.dark.worst.ratio +
      ":1（" +
      verify.dark.worst.token +
      "）"
  );
  for (const f of fails) console.error("  FAIL " + f.name + " → " + f.detail);
  for (const w of verify.warns ?? []) console.error("  WARN " + w.name + " → " + w.detail);
  if (fails.length) process.exitCode = 1;
}
if (!flag("--print")) console.error("[ztheme-to-dsh] 已写入 " + join(outDir, spec.id + ".json"));

// ---------- 可选：写进正在运行实例的 pref 镜像 ----------
// 插件启动时会 GET /dsh-zhuoer-theme/api/pref，只在 remote.savedAt > localSaved 时才采纳，
// 所以写镜像的语义是「下次打开页面生效」，且不会覆盖用户本地更新的那份。
if (flag("--apply")) {
  // 校验有 FAIL 就先别写进实例：写入等于让整套 UI 用上对比度不达标的文字色，
  // 而且「写了才发现」比「没写」更难收拾。要看效果可以 --force。
  const fails = verify ? verify.checks.filter((c) => !c.pass) : [];
  if (fails.length && !flag("--force")) {
    console.error("\n[ztheme-to-dsh] 派生校验有 " + fails.length + " 条 FAIL，没有写入实例偏好：");
    for (const f of fails) console.error("  FAIL " + f.name + " → " + f.detail);
    console.error("  要么修主题，要么加 --force 强制写入（文字对比不达标也照装）");
    process.exitCode = 1;
  } else {
    const applied = applyToPref(spec, outDir);
    console.error("\n[ztheme-to-dsh] 已写入实例偏好：" + applied.prefPath);
    console.error("  主题：" + spec.id + "（" + spec.label + "）  备份：" + applied.backupPath);
    console.error(
      "  生效方式：**退出 DSH 再打开**（客户端只在启动时比对 savedAt，刷新页面不重读）。切回："
    );
    console.error("  " + applied.revert);
  }
}

function applyToPref(specIn, dir) {
  const home = process.env.USERPROFILE || process.env.HOME || "";
  const profiles = join(home, ".dsh", "profiles");
  const wanted = valueOf("--profile");

  // 显式指定 profile：只认它，找不到就报错，不猜
  let prefPath = "";
  if (wanted) {
    prefPath = join(profiles, wanted, "dsh-zhuoer-theme", "pref.json");
    if (!existsSync(prefPath)) {
      die(
        "--profile " + wanted + " 下没有 pref.json（先启动一次该 profile 的 DSH）：" + prefPath,
        2
      );
    }
  } else {
    // 没指定就按 mtime 取最新的那个——但这台机器上可能同时有 web / desktop / 测试 profile，
    // 猜错就会写进没人用的那份、看着像「改了没生效」。所以把候选与选中项都打出来。
    const cands = [];
    if (existsSync(profiles)) {
      for (const name of readdirSync(profiles)) {
        const p = join(profiles, name, "dsh-zhuoer-theme", "pref.json");
        if (existsSync(p)) cands.push({ p, name, t: statSync(p).mtimeMs });
      }
    }
    const glob = join(home, ".dsh", "dsh-zhuoer-theme", "pref.json");
    if (existsSync(glob)) cands.push({ p: glob, name: "(全局)", t: statSync(glob).mtimeMs });
    if (!cands.length) die("找不到 zhuoer 的 pref.json（先启动一次 DSH）", 2);
    cands.sort((a, b) => b.t - a.t);
    prefPath = cands[0].p;
    console.error(
      "[ztheme-to-dsh] 没给 --profile，按最近修改时间选中 " +
        cands[0].name +
        " 的 pref；候选：" +
        cands.map((c) => c.name).join(" / ") +
        "。写错了就在重跑时加 --profile <name>"
    );
  }

  // 容忍 BOM：别的编辑器/工具写过 pref.json 时会带上，JSON.parse 会当场炸
  const previous = JSON.parse(readFileSync(prefPath, "utf8").replace(/^\uFEFF/, ""));
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = join(dir, "pref-backup-" + stamp + ".json");
  writeFileSync(backupPath, JSON.stringify(previous, null, 2) + "\n", "utf8");

  const next = { ...previous };
  next.customThemes = (previous.customThemes || []).filter((c) => c.id !== specIn.id);
  next.customThemes.push(specIn);
  next.theme = specIn.id;
  next.savedAt = Date.now();
  const tmp = prefPath + ".tmp";
  writeFileSync(tmp, JSON.stringify(next, null, 2), "utf8");
  renameSync(tmp, prefPath);

  return {
    prefPath,
    backupPath,
    revert:
      "node -e \"const fs=require('fs');fs.copyFileSync(" +
      JSON.stringify(backupPath) +
      "," +
      JSON.stringify(prefPath) +
      ')"',
  };
}

// ---------- 校验实现：从 client.js 的 #region derive 抠真实现 ----------
async function runVerify(specIn, dir, themes, themeIds) {
  const src = readFileSync(join(dir, "client.js"), "utf8");
  const start = src.indexOf("// #region derive");
  const end = src.indexOf("// #endregion derive");
  if (start < 0 || end < 0) throw new Error("client.js 里找不到 #region derive 标记");
  const region = src.slice(start, end);
  const grabFn = (name) => {
    const i = src.indexOf("function " + name + "(");
    if (i < 0) throw new Error("找不到 function " + name);
    const open = src.indexOf("{", i);
    let depth = 0,
      j = open,
      inS = false,
      esc = false;
    for (; ; j++) {
      if (j >= src.length) throw new Error("无法定位函数体 " + name);
      const c = src[j];
      if (inS) {
        if (esc) esc = false;
        else if (c === "\\") esc = true;
        else if (c === '"') inS = false;
        continue;
      }
      if (c === '"') {
        inS = true;
        continue;
      }
      if (c === "{") depth++;
      else if (c === "}") {
        depth--;
        if (depth === 0) {
          j++;
          break;
        }
      }
    }
    return src.slice(i, j);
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
      "\nreturn { ANCHOR_GROUPS, buildCustomTokens, sanitizeCustomSpec, zrContrast };"
  );
  const api = make(themes, themeIds);
  const spec = api.sanitizeCustomSpec(specIn);
  const checks = [];
  /** 不阻断、但要如实报的项（例如作者自己的彩底文字没到 AA）。 */
  const warns = [];
  const ok = (name, pass, detail) => checks.push({ name, pass: !!pass, detail });
  ok(
    "spec 通过 sanitizeCustomSpec",
    !!spec,
    spec ? "id=" + spec.id + " base=" + spec.base : "被拒"
  );

  // 阶梯漂移自校验：本文件的深色档位（4/8/12/16%）是插件 DEPTH_LADDER 的镜像。
  // 插件一改而这里没跟，转换出来的层序就会静默偏离，所以每次派生校验都顺手对一遍。
  const ladder = {};
  for (const m of region.matchAll(/'(--dsw-alias-bg-layer-\d)',\s*([\d.]+)\]/g)) {
    ladder[m[1]] = parseFloat(m[2]);
  }
  const wantLadder = {
    "--dsw-alias-bg-layer-1": 0.04,
    "--dsw-alias-bg-layer-2": 0.08,
    "--dsw-alias-bg-layer-3": 0.12,
    "--dsw-alias-bg-layer-4": 0.16,
  };
  const drift = Object.keys(wantLadder).filter((k) => ladder[k] !== wantLadder[k]);
  ok(
    "插件阶梯与转换器档位一致（4/8/12/16%）",
    drift.length === 0,
    drift.length
      ? drift.map((k) => k.replace("--dsw-alias-", "") + " 插件 " + ladder[k]).join("；")
      : "一致"
  );

  if (!spec)
    return {
      checks,
      light: { tokens: 0, worst: { token: "-", ratio: 0 } },
      dark: { tokens: 0, worst: { token: "-", ratio: 0 } },
    };

  const TEXT = [
    "--dsw-alias-label-primary",
    "--dsw-alias-label-secondary",
    "--dsw-alias-label-tertiary",
    "--dsw-alias-label-caption",
    "--dsw-alias-label-dimmed",
    "--dsw-alias-hovercard-label-primary",
    "--dsw-alias-hovercard-label-secondary",
    "--dsw-alias-hovercard-label-tertiary",
    "--dsw-alias-json-tree-string",
    "--dsw-alias-json-tree-number",
    "--dsw-alias-json-tree-keyword",
    "--dsw-alias-label-error",
    "--dsw-alias-state-warn-label",
  ];
  const out = {};
  for (const scheme of ["light", "dark"]) {
    const tokens = api.buildCustomTokens(spec, scheme);
    const rows = TEXT.filter((k) => tokens[k]).map((k) => ({
      token: k,
      ratio: Number(api.zrContrast(tokens[k], tokens["--dsw-alias-bg-base"]).toFixed(2)),
    }));
    const worst = rows.sort((a, b) => a.ratio - b.ratio)[0] || { token: "-", ratio: 0 };
    ok(
      scheme + ": 文字 token 全部 ≥ 4.5:1",
      rows.every((r) => r.ratio >= 4.5),
      "最差 " + worst.token + " = " + worst.ratio + ":1"
    );

    // 彩底文字：我们按作者的 primary-foreground 写死了这一档，插件的 ensureReadableOn
    // 不会再兜底（它的写入在覆盖之前）。作者自己就可能是白字压浅蓝（不到 4.5），
    // 这时**不拦**——跟随作者是这套转换的口径——但要报出来，别让人以为达标了。
    const fill = tokens["--dsw-alias-button-primary-fill"] || tokens["--dsw-alias-brand-primary"];
    const onColor = tokens["--dsw-alias-label-primary-foreground"];
    if (fill && onColor) {
      const ratio = api.zrContrast(fill, onColor);
      if (ratio !== null && ratio < 4.5) {
        warns.push({
          name: scheme + ": 主按钮字色低于 AA",
          detail:
            String(onColor) +
            " on " +
            String(fill) +
            " = " +
            ratio.toFixed(2) +
            ":1（插件应用时会换成黑白；要保住作者字色就加 --aa-shift 挪底色）",
        });
      }
    }
    for (const g of api.ANCHOR_GROUPS) {
      const want = spec[scheme][g.anchor];
      if (want)
        ok(
          scheme + ": 锚点 " + g.key + " 未被改写",
          String(tokens[g.anchor]).toLowerCase() === want.toLowerCase(),
          String(tokens[g.anchor])
        );
    }
    out[scheme] = { tokens: Object.keys(tokens).length, worst, bg: tokens["--dsw-alias-bg-base"] };
  }
  return { checks, warns, ...out };
}
