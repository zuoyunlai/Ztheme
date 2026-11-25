#!/usr/bin/env node
/**
 * 人工规则的一致性门禁（check:rules）。
 *
 * 人工规则可以比派生规则更聪明（能写适用场景与禁用组合），但**不能与令牌事实打架**。
 * 本脚本把「打架」变成 CI 可见的事实：
 * - control / card 档位必须与 radius 数值一致（modal 允许 md/lg 两种意图，只告警）
 * - headingWeight 必须是 400-900 的数字字符串，且不小于 bodyWeight
 * - forbidden 至少 3 条；intent 非空
 * - 引用的预设必须真的存在
 *
 * 阈值与 utils/preset-rules.ts 的 radiusTiers() 保持同一套：
 *   control: <=0.35rem sm / <=0.5rem md / 其余 lg
 *   card:    <=0.5rem md / 其余 lg
 *
 * 用法：node scripts/check-rules.mjs [--dir public/r/themes]
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const dirIdx = args.indexOf("--dir");
const THEMES_DIR = dirIdx >= 0 ? args[dirIdx + 1] : join("public", "r", "themes");

const RULES_FILE = join("data", "preset-rules.json");

let rules;
try {
  rules = JSON.parse(readFileSync(RULES_FILE, "utf8"));
} catch (e) {
  console.error("[check:rules] 读不到 " + RULES_FILE + "：" + String(e?.message ?? e).slice(0, 120));
  process.exit(1);
}

const hard = [];
const soft = [];

const tiers = (rem) => ({
  control: rem <= 0.35 ? "sm" : rem <= 0.5 ? "md" : "lg",
  card: rem <= 0.5 ? "md" : "lg",
  modal: rem >= 0.75 ? "xl" : "lg",
});

for (const [slug, rule] of Object.entries(rules)) {
  let item;
  try {
    item = JSON.parse(readFileSync(join(THEMES_DIR, slug + ".json"), "utf8"));
  } catch {
    hard.push("引用的预设不存在：" + slug + "（找不到 " + join(THEMES_DIR, slug + ".json") + "）");
    continue;
  }

  const radiusRaw = item.cssVars?.light?.radius ?? item.cssVars?.dark?.radius;
  const m = typeof radiusRaw === "string" ? radiusRaw.trim().match(/^([\d.]+)\s*rem$/) : null;
  if (!m) {
    soft.push(slug + "：radius 不是 rem 数值（" + String(radiusRaw) + "），跳过档位比对");
  } else {
    const expected = tiers(parseFloat(m[1]));
    if (rule.radius?.control !== expected.control) {
      hard.push(
        slug + "：control 声明 " + rule.radius?.control + "，但 radius=" + radiusRaw + " 对应 " + expected.control
      );
    }
    if (rule.radius?.card !== expected.card) {
      hard.push(slug + "：card 声明 " + rule.radius?.card + "，但 radius=" + radiusRaw + " 对应 " + expected.card);
    }
    if (rule.radius?.modal !== expected.modal && rule.radius?.modal !== "md") {
      soft.push(
        slug + "：modal 声明 " + rule.radius?.modal + "，radius=" + radiusRaw + " 通常是 " + expected.modal
      );
    }
  }

  const hw = Number(rule.type?.headingWeight);
  const bw = Number(rule.type?.bodyWeight);
  if (!Number.isFinite(hw) || hw < 400 || hw > 900) hard.push(slug + "：headingWeight 必须是 400-900 的数字，当前 " + rule.type?.headingWeight);
  if (!Number.isFinite(bw) || bw < 300 || bw > 900) hard.push(slug + "：bodyWeight 必须是 300-900 的数字，当前 " + rule.type?.bodyWeight);
  if (Number.isFinite(hw) && Number.isFinite(bw) && hw < bw) hard.push(slug + "：headingWeight(" + hw + ") 小于 bodyWeight(" + bw + ")");

  if (!rule.intent || String(rule.intent).trim().length < 6) hard.push(slug + "：intent 缺失或过短");
  const forbidden = Array.isArray(rule.forbidden) ? rule.forbidden : [];
  if (forbidden.length < 3) hard.push(slug + "：forbidden 至少 3 条，当前 " + forbidden.length);

  for (const key of ["control", "card", "modal"]) {
    const v = rule.radius?.[key];
    if (!["sm", "md", "lg", "xl"].includes(v)) hard.push(slug + "：" + key + " 非法档位 " + v);
  }
}

console.log("[check:rules] 校验 " + Object.keys(rules).length + " 条人工规则（" + RULES_FILE + "）");
if (soft.length) {
  console.log("[check:rules] 告警 " + soft.length + " 条（不阻断）：");
  for (const s of soft) console.log("  · " + s);
}
if (hard.length) {
  console.error("[check:rules] 阻断问题 " + hard.length + " 条：");
  for (const h of hard) console.error("  × " + h);
  process.exit(1);
}
console.log("[check:rules] 通过（阻断 0 条）");
