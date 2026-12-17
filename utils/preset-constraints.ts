import {
  type PresetRuleEntry,
  type RuleAssertion,
  type RuleAssertionResult,
  assertionsFor,
  evaluateAssertions,
} from "@/utils/preset-rules";

/**
 * 规则的「可读视图」：把断言与散文拆到两个 level，供 /r/themes/<id>/rules 与 CLI 共用。
 *
 * 为什么要拆：此前 `forbidden` 是纯散文，却被原样返回给 agent，agent 无从分辨
 * 「必须遵守」与「作者建议」。拆开之后 hard 那一侧 100% 可被脚本复算（assertions），
 * advisory 那一侧明确标注不是约束。
 */

export type RuleConstraint = {
  text: string;
  level: "hard" | "advisory";
  /** hard 才有：断言的种类，便于调用方按类型处理 */
  kind?: RuleAssertion["kind"];
};

type StylesLike = { light?: Record<string, unknown>; dark?: Record<string, unknown> } | undefined;

export function ruleConstraints(
  rules: PresetRuleEntry,
  styles: StylesLike,
  precomputedResults?: RuleAssertionResult[]
): RuleConstraint[] {
  const results =
    precomputedResults ??
    evaluateAssertions(rules.assertions ?? assertionsFor(rules, styles), styles);
  const hard: RuleConstraint[] = results.map((r) => ({
    text: r.about,
    level: "hard" as const,
    kind: r.kind,
  }));
  const advisory: RuleConstraint[] = (rules.advisory ?? []).map((text) => ({ text, level: "advisory" as const }));
  return [...hard, ...advisory];
}
