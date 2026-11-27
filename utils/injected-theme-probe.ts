/**
 * 注入后的回读校验：写入成功 ≠ 生效。
 *
 * 与 palette 的 TOKEN_PROBE 同源思路 —— 宿主样式表、更高特异性规则、
 * 或变量名变更都会让 setProperty 静默无效，只查「有没有值」会得到假健康，
 * 所以这里比对计算值与期望值。
 *
 * 注意：本函数只做比较，不碰 DOM 读写；读值由调用方传入，便于纯 node 测试。
 * 浏览器侧接线在 hooks/use-iframe-theme-injector.ts，**尚未在真实浏览器验证**。
 */

/** 与 data/preset-checks.json 的 5 组配对同源，外加容器底色。 */
export const PROBE_KEYS = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
] as const;

export type ProbeResult = { ok: boolean; checked: number; mismatches: string[] };

/** 归一化：去空白、统一小写、把 oklch/hsl 里的多余空格压平。 */
// 归一化时把逗号当空格处理：
// 同一颜色可能写成 oklch(0.98 0.01 90) 或 oklch(0.98, 0.01, 90)，
// 计算值与原值不一定同形，只比语义。
const norm = (v: string): string =>
  String(v ?? "")
    .trim()
    .toLowerCase()
    .replace(/,/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s*([()/])\s*/g, "$1");

/**
 * @param getComputed 传入变量名（如 "background"），返回计算值
 * @param expected    期望的 token 值（主题 styles）
 */
export function probeInjectedTheme(
  getComputed: (key: string) => string,
  expected: Record<string, unknown>
): ProbeResult {
  const mismatches: string[] = [];
  let checked = 0;
  for (const key of PROBE_KEYS) {
    const want = expected[key];
    if (typeof want !== "string" || !want.trim()) continue;
    checked++;
    const got = getComputed(key);
    if (!got.trim()) {
      mismatches.push(key + "：未写入（计算值为空）");
      continue;
    }
    if (norm(got) !== norm(want)) {
      mismatches.push(key + "：期望 " + norm(want) + "，实得 " + norm(got));
    }
  }
  return { ok: mismatches.length === 0, checked, mismatches };
}
