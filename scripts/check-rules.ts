#!/usr/bin/env node
/**
 * 人工规则的一致性门禁（check:rules）。
 *
 * 人工规则可以比派生规则更聪明（能写适用场景与禁用组合），但**不能与令牌事实打架**，
 * 也不能把「判不了的建议」伪装成硬约束。本脚本把这些变成 CI 可见的事实：
 * - `forbidden` 字段已废弃，出现即阻断（改用 advisory，level 由接口如实标注）
 * - advisory 至少 3 条、每条非空
 * - assertions 可省略（省略时由令牌派生），一旦写了就必须是白名单里的种类与取值
 * - control / card / modal 档位必须与 radius 数值一致（modal 不再有 "md" 例外）
 * - headingWeight 必须是 400-900 的数字字符串，且不小于 bodyWeight
 *
 * 阈值与断言白名单统一来自 utils/preset-rules.ts（radiusTiers / ASSERTION_KINDS）。
 *
 * 用法：node --import tsx scripts/check-rules.ts [--dir public/r/themes]
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  ASSERTION_KINDS,
  assertionKindSpec,
  numberFromRem,
  radiusTiers,
} from "../utils/preset-rules";

import { createArgv } from "./lib/argv.mjs";

const { valueOf } = createArgv();
const THEMES_DIR = valueOf("--dir") ?? join("public", "r", "themes");
const RULES_FILE = join("data", "preset-rules.json");

type RuleEntry = {
  intent?: unknown;
  forbidden?: unknown;
  advisory?: unknown;
  assertions?: unknown;
  radius?: Record<string, unknown>;
  type?: { headingWeight?: unknown; bodyWeight?: unknown };
};

type RegistryItem = {
  cssVars?: {
    light?: { radius?: unknown };
    dark?: { radius?: unknown };
  };
};

let rules: Record<string, RuleEntry>;
try {
  rules = JSON.parse(readFileSync(RULES_FILE, "utf8")) as Record<string, RuleEntry>;
} catch (e) {
  const message = (e as { message?: unknown })?.message ?? e;
  console.error("[check:rules] 读不到 " + RULES_FILE + "：" + String(message).slice(0, 120));
  process.exit(1);
}

const hard: string[] = [];
const soft: string[] = [];
let advisoryTotal = 0;
let assertionTotal = 0;

for (const [slug, rule] of Object.entries(rules)) {
  let item: RegistryItem;
  try {
    item = JSON.parse(
      readFileSync(join(THEMES_DIR, slug + ".json"), "utf8")
    ) as RegistryItem;
  } catch {
    hard.push("引用的预设不存在：" + slug + "（找不到 " + join(THEMES_DIR, slug + ".json") + "）");
    continue;
  }

  // 已废弃字段：留着它等于继续把散文当约束返回给 agent
  if ("forbidden" in rule) {
    hard.push(slug + "：forbidden 字段已废弃，请改用 advisory（接口会标注 level: advisory）");
  }

  const advisory = Array.isArray(rule.advisory) ? rule.advisory : [];
  advisoryTotal += advisory.length;
  if (advisory.length < 3) hard.push(slug + "：advisory 至少 3 条，当前 " + advisory.length);
  for (const text of advisory) {
    if (typeof text !== "string" || text.trim().length < 6) {
      hard.push(slug + "：advisory 里有空条目或过短条目（" + JSON.stringify(text) + "）");
    }
  }

  if (rule.assertions !== undefined) {
    if (!Array.isArray(rule.assertions) || rule.assertions.length === 0) {
      hard.push(slug + "：assertions 若写了就必须是非空数组");
    } else {
      for (const a of rule.assertions) {
        const assertion = (a ?? {}) as { kind?: unknown; token?: unknown; expect?: unknown };
        const spec = assertionKindSpec(assertion.kind);
        if (!spec) {
          hard.push(
            slug +
              "：assertions 出现未知种类 " +
              String(assertion.kind) +
              "（白名单：" +
              Object.keys(ASSERTION_KINDS).join("/") +
              "）"
          );
          continue;
        }
        assertionTotal += 1;
        if (spec.token && !spec.token.includes(String(assertion.token))) {
          hard.push(slug + "：" + assertion.kind + " 的 token 非法 " + String(assertion.token));
        }
        if (!spec.expect.includes(String(assertion.expect))) {
          hard.push(
            slug + "：assertions." + assertion.kind + " 的 expect 非法 " + String(assertion.expect)
          );
        }
      }
    }
  }

  const radiusRaw = item.cssVars?.light?.radius ?? item.cssVars?.dark?.radius;
  const radiusRem = numberFromRem(radiusRaw);
  if (radiusRem === null) {
    soft.push(slug + "：radius 不是 rem 数值（" + String(radiusRaw) + "），跳过档位比对");
  } else {
    const expected = radiusTiers(radiusRem);
    if (rule.radius?.control !== expected.control) {
      hard.push(
        slug + "：control 声明 " + rule.radius?.control + "，但 radius=" + radiusRaw + " 对应 " + expected.control
      );
    }
    if (rule.radius?.card !== expected.card) {
      hard.push(
        slug + "：card 声明 " + rule.radius?.card + "，但 radius=" + radiusRaw + " 对应 " + expected.card
      );
    }
    if (rule.radius?.modal !== expected.modal) {
      hard.push(
        slug + "：modal 声明 " + rule.radius?.modal + "，但 radius=" + radiusRaw + " 对应 " + expected.modal
      );
    }
  }

  const hw = Number(rule.type?.headingWeight);
  const bw = Number(rule.type?.bodyWeight);
  if (!Number.isFinite(hw) || hw < 400 || hw > 900) {
    hard.push(slug + "：headingWeight 必须是 400-900 的数字，当前 " + rule.type?.headingWeight);
  }
  if (!Number.isFinite(bw) || bw < 300 || bw > 900) {
    hard.push(slug + "：bodyWeight 必须是 300-900 的数字，当前 " + rule.type?.bodyWeight);
  }
  if (Number.isFinite(hw) && Number.isFinite(bw) && hw < bw) {
    hard.push(slug + "：headingWeight(" + hw + ") 小于 bodyWeight(" + bw + ")");
  }

  if (!rule.intent || String(rule.intent).trim().length < 6) {
    hard.push(slug + "：intent 缺失或过短");
  }

  for (const key of ["control", "card", "modal"]) {
    const v = rule.radius?.[key];
    if (!["sm", "md", "lg", "xl"].includes(v as string)) {
      hard.push(slug + "：" + key + " 非法档位 " + String(v));
    }
  }
}

console.log(
  "[check:rules] 校验 " +
    Object.keys(rules).length +
    " 条人工规则；advisory " +
    advisoryTotal +
    " 条，显式 assertions " +
    assertionTotal +
    " 条（省略的由令牌派生）"
);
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
