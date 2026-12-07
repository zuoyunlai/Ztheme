/**
 * AI 生成主题的确定性评测（切片 D）。
 *
 * 立场：只判**能靠令牌直接算**的几条，不评分、不加权。理由与 check-aesthetics.mjs 一致：
 * 配色没有客观总分，一旦引入权重，阈值就会变成调参现场。
 *
 * 这里刻意不做的事：
 * - 不联网、不调模型。评测对象是**已保存的模型输出样本**（tests/fixtures/ai-themes）。
 * - 不判「好不好看」。判的是「有没有踩到我们在提示词里明确禁止的坑」。
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { contrastRatio } from "../../utils/contrast-check";

export type Styles = { light?: Record<string, unknown>; dark?: Record<string, unknown> };
export type RadiusTier = "sharp" | "soft" | "round";

export type EvalExpect = {
  /** light 主色的 oklch 色相区间（度，0-360） */
  primaryHue?: [number, number];
  /** light 主色的色度上限（接近中性色时用） */
  primaryChromaMax?: number;
  /** light accent 的色相区间 */
  accentHue?: [number, number];
  /** light 背景的色度上限（「表面染色而不是纯白」） */
  bgChromaMax?: number;
  /** dark 背景的 oklch L 上限（深色模式真的深） */
  darkBgLMax?: number;
  /** 圆角档位（sharp = 控件 sm，soft = 控件 md，round = 控件 lg）。档位边界附近用数组，避免 0.0625rem 的差变成红 */
  radiusTier?: RadiusTier | RadiusTier[];
  /** 对比度下限：正文/卡片/浮层三组按它，主/次按钮固定按 3 */
  contrastMin?: number;
};

export type EvalCase = { id: string; prompt: string; expect: EvalExpect };
export type CheckResult = { name: string; ok: boolean; detail: string };

const REQUIRED_PAIRS: [string, string][] = [
  ["background", "foreground"],
  ["card", "card-foreground"],
  ["popover", "popover-foreground"],
  ["primary", "primary-foreground"],
  ["secondary", "secondary-foreground"],
];

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();

/** hex 或 oklch() 转 oklch。解析不了返回 null（不猜）。 */
export function toOklch(value: unknown): { l: number; c: number; h: number } | null {
  const raw = norm(value);
  const ok = raw.match(/^oklch\(\s*([\d.]+)%?\s+([\d.]+)\s+([\d.]+)/);
  if (ok) {
    const rawL = ok[1];
    const rawC = ok[2];
    const rawH = ok[3];
    if (!rawL || !rawC || !rawH) return null;
    const l = rawL.endsWith("%") || parseFloat(rawL) > 1 ? parseFloat(rawL) / 100 : parseFloat(rawL);
    return { l, c: parseFloat(rawC), h: parseFloat(rawH) % 360 };
  }
  const hex = raw.match(/^#([0-9a-f]{6})$/);
  if (!hex) return null;
  const hexBody = hex[1];
  if (!hexBody) return null;
  const n = parseInt(hexBody, 16);
  const srgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const lin = srgb.map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))) as [
    number,
    number,
    number,
  ];
  const [r, g, b] = lin;
  const L = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const M = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const S = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const l_ = Math.cbrt(L);
  const m_ = Math.cbrt(M);
  const s_ = Math.cbrt(S);
  const okL = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const okA = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const okB = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  const c = Math.sqrt(okA * okA + okB * okB);
  let h = (Math.atan2(okB, okA) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l: okL, c, h };
}

export const tierOf = (rem: number): "sharp" | "soft" | "round" =>
  rem <= 0.35 ? "sharp" : rem <= 0.5 ? "soft" : "round";

const radiusRem = (styles: Styles) => {
  const raw = styles.light?.radius ?? styles.dark?.radius;
  const m = norm(raw).match(/^([\d.]+)\s*rem$/);
  const rawRem = m?.[1];
  return rawRem ? parseFloat(rawRem) : 0.5;
};

const ratio = (fg: unknown, bg: unknown): number | null => {
  const r = contrastRatio(fg, bg);
  return typeof r === "number" && Number.isFinite(r) ? r : null;
};

/** 逐条判定。每条都给 ok，不产生 unknown。 */
export function gradeTheme(styles: Styles, expect: EvalExpect): CheckResult[] {
  const light = styles.light ?? {};
  const dark = styles.dark ?? {};
  const out: CheckResult[] = [];
  const primary = toOklch(light.primary);
  const accent = toOklch(light.accent);
  const bg = toOklch(light.background);
  const darkBg = toOklch(dark.background);

  if (expect.primaryHue) {
    const [min, max] = expect.primaryHue;
    const ok = primary !== null && primary.h >= min && primary.h <= max;
    out.push({ name: "primary-hue", ok, detail: primary ? "h=" + primary.h.toFixed(1) + "，要求 " + min + ".." + max : "primary 解析不了：" + String(light.primary) });
  }
  if (expect.primaryChromaMax !== undefined) {
    const ok = primary !== null && primary.c <= expect.primaryChromaMax;
    out.push({ name: "primary-chroma-max", ok, detail: primary ? "c=" + primary.c.toFixed(3) + "，上限 " + expect.primaryChromaMax : "primary 解析不了" });
  }
  if (expect.accentHue) {
    const [min, max] = expect.accentHue;
    const ok = accent !== null && accent.h >= min && accent.h <= max;
    out.push({ name: "accent-hue", ok, detail: accent ? "h=" + accent.h.toFixed(1) + "，要求 " + min + ".." + max : "accent 解析不了：" + String(light.accent) });
  }
  if (expect.bgChromaMax !== undefined) {
    const ok = bg !== null && bg.c <= expect.bgChromaMax;
    out.push({ name: "bg-chroma-max", ok, detail: bg ? "light bg c=" + bg.c.toFixed(3) + "，上限 " + expect.bgChromaMax : "light.background 解析不了" });
  }
  if (expect.darkBgLMax !== undefined) {
    const ok = darkBg !== null && darkBg.l <= expect.darkBgLMax;
    out.push({ name: "dark-bg-l-max", ok, detail: darkBg ? "dark bg L=" + darkBg.l.toFixed(3) + "，上限 " + expect.darkBgLMax : "dark.background 解析不了" });
  }
  if (expect.radiusTier) {
    const want = Array.isArray(expect.radiusTier) ? expect.radiusTier : [expect.radiusTier];
    const actual = tierOf(radiusRem(styles));
    out.push({
      name: "radius-tier",
      ok: want.includes(actual),
      detail: "实测 " + actual + "（" + radiusRem(styles) + "rem），要求 " + want.join("|"),
    });
  }

  const missing: string[] = [];
  for (const [base, fg] of REQUIRED_PAIRS) {
    for (const [mode, map] of [["light", light], ["dark", dark]] as const) {
      if (!map[base] || !map[fg]) missing.push(mode + "." + base + "/" + fg);
    }
  }
  out.push({ name: "pairs-complete", ok: missing.length === 0, detail: missing.length ? "缺 " + missing.slice(0, 4).join("、") : "5 组语义对在亮暗两模式都齐" });

  const min = expect.contrastMin ?? 4.5;
  const low: string[] = [];
  for (const [mode, map] of [["light", light], ["dark", dark]] as const) {
    for (const [base, fg] of REQUIRED_PAIRS) {
      const r = ratio(map[fg], map[base]);
      if (r === null) continue;
      const floor = base === "primary" || base === "secondary" ? 3 : min;
      if (r < floor) low.push(mode + "." + base + "=" + r.toFixed(2) + "<" + floor);
    }
  }
  out.push({ name: "contrast", ok: low.length === 0, detail: low.length ? low.join("，") : "全部达标" });

  const pure = ["#ffffff", "#000000"];
  const pureHits = [
    ["light.background", light.background],
    ["dark.background", dark.background],
  ].filter(([, v]) => pure.includes(norm(v)));
  out.push({ name: "no-pure-surface", ok: pureHits.length === 0, detail: pureHits.length ? pureHits.map(([k, v]) => k + "=" + String(v)).join("，") : "底色不是纯黑/纯白" });

  return out;
}

export function loadCases(path: string): EvalCase[] {
  const parsed = JSON.parse(readFileSync(path, "utf8")) as { cases?: EvalCase[] };
  if (!Array.isArray(parsed.cases)) throw new Error(path + " 缺少 cases 数组");
  return parsed.cases;
}

/**
 * 指纹不读文件内容，只读 git 为每个文件算好的 blob 哈希。
 *
 * 读内容时，同一份提交在 Windows 与 Linux 上会因为 CRLF、BOM、编辑器回写算出两个值
 * （2026-11-28 实测：本机一个、CI 一个，门禁长期只在一边有效）。blob 哈希存在 .git 里，
 * 由提交本身决定，跨平台、跨机器都只有一个值。
 *
 * 未跟踪文件（临时目录里的测试文件、还没 git add 的新样本）没有 blob，退回哈希内容。
 */
/**
 * 统一成正斜杠。
 *
 * Windows 上 `join()` 产出的是反斜杠，而 `git ls-tree` 的 pathspec 只认正斜杠。
 * 不做这一步的话，凡是经 join() 拼出来的路径（data/ai-eval-cases.json、
 * tests/fixtures/*.json）都会匹配 0 个文件，**静默退回内容哈希**——
 * 那正是 blob 哈希本要避免的跨平台差异（CRLF/BOM）。
 * 2026-12-02 实测：11 个输入文件里只有 4 个真拿到了 blob，其余 7 个一直在走内容哈希。
 */
function toPosix(relativePath: string): string {
  return relativePath.split("\\").join("/");
}

function blobHashes(files: string[]): Map<string, string> {
  const map = new Map<string, string>();
  const posixFiles = files.map(toPosix);
  try {
    const out = execFileSync("git", ["ls-tree", "HEAD", "--", ...posixFiles], {
      cwd: process.cwd(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 8 * 1024 * 1024,
    });
    for (const line of out.split("\n")) {
      const tab = line.indexOf("\t");
      if (tab < 0) continue;
      const blob = line.slice(0, tab).split(/\s+/)[2];
      if (blob) map.set(toPosix(line.slice(tab + 1)), blob);
    }
  } catch {
    // 不是 git 仓库：全部走内容哈希
  }
  return map;
}

/** 指纹覆盖「提示词 + 评测器 + 用例 + 样本」：任一改动都会让旧批准失效。 */
export function fingerprint(files: string[]): string {
  const digest = createHash("sha256");
  const blobs = blobHashes(files);
  for (const rel of [...files].sort()) {
    digest.update(toPosix(rel) + "\0");
    const blob = blobs.get(toPosix(rel));
    if (blob) {
      digest.update("blob:" + blob);
    } else {
      const text = readFileSync(join(process.cwd(), rel), "utf8")
        .replace(/^\uFEFF/, "")
        .replace(/\r\n?/g, "\n");
      digest.update("file:" + createHash("sha256").update(text).digest("hex"));
    }
    digest.update("\0");
  }
  return digest.digest("hex");
}
