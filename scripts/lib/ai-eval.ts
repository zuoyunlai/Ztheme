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
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { toOklch, toOklchIgnoringAlpha } from "../../utils/color-core.mjs";
import { contrastRatio } from "../../utils/contrast-check";

export { toOklch };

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
  // 色相/色度/明度是颜色自身的属性，不受 alpha 影响：带 alpha 的输出按去掉 alpha 后判定。
  // 对比度不适用（半透明叠在什么底色上未知），仍走 color-core 的 null → 跳过。
  const primary = toOklchIgnoringAlpha(light.primary);
  const accent = toOklchIgnoringAlpha(light.accent);
  const bg = toOklchIgnoringAlpha(light.background);
  const darkBg = toOklchIgnoringAlpha(dark.background);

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
 * 统一成正斜杠：指纹的键必须平台无关。
 *
 * Windows 上 `join()` 产出反斜杠、Linux 是正斜杠；键若直接用原路径，
 * 同一棵树在两边会算出两个指纹（本地绿、CI 恒红）。
 */
function toPosix(relativePath: string): string {
  return relativePath.split("\\").join("/");
}

/**
 * 指纹覆盖「提示词 + 评测器 + 用例 + 样本」：任一改动都会让旧批准失效。
 *
 * 哈希的是**工作区**内容（去 BOM、CRLF→LF 归一），不是 HEAD 的 blob。
 * 之前取 `git ls-tree HEAD` 的 blob，未提交的评测器改动会被静默放行——
 * 用新代码跑用例、拿旧指纹比对（2026-12-17 实测）。归一化本身已经保证
 * Windows（CRLF 检出）与 CI（LF）算出同一个值，不需要靠 blob 规避跨平台差异。
 */
export function fingerprint(files: string[]): string {
  const digest = createHash("sha256");
  for (const rel of files.map(toPosix).sort()) {
    const text = readFileSync(join(process.cwd(), rel), "utf8")
      .replace(/^\uFEFF/, "")
      .replace(/\r\n?/g, "\n");
    digest.update(rel + "\0file:" + createHash("sha256").update(text).digest("hex") + "\0");
  }
  return digest.digest("hex");
}
