import assert from "node:assert/strict";
import test from "node:test";

import {
  assertionsFor,
  deriveRules,
  evaluateAssertions,
  getPresetRules,
  radiusTiers,
  type RuleAssertion,
} from "../utils/preset-rules";
import { defaultPresets } from "../utils/theme-presets";

type Preset = { label?: string; styles: never };
const presets = defaultPresets as unknown as Record<string, Preset>;

test("42 套预设的断言全部可判定且全部满足（没有 unknown 档）", () => {
  let total = 0;
  const failing: string[] = [];
  for (const slug of Object.keys(presets).sort()) {
    const p = presets[slug];
    const { rules } = getPresetRules(slug, p.label ?? slug, p.styles);
    const assertions = rules.assertions ?? assertionsFor(rules, p.styles);
    assert.ok(assertions.length >= 4, slug + " 至少要有 4 条断言");
    for (const r of evaluateAssertions(assertions, p.styles)) {
      total += 1;
      // ok 必须是布尔值：判不了就不该写进断言
      assert.equal(typeof r.ok, "boolean", slug + " " + r.kind + " 的 ok 不是布尔");
      if (!r.ok) failing.push(slug + " " + r.kind + " —— " + r.detail);
    }
  }
  assert.equal(failing.length, 0, failing.slice(0, 6).join("\n"));
  assert.ok(total > 42 * 4, "断言总数 " + total);
});

test("改动圆角会让 radius-tier 断言失败（断言真的在判，不是恒真）", () => {
  const slug = "modern-minimal";
  const p = presets[slug];
  const { rules } = getPresetRules(slug, p.label ?? slug, p.styles);
  const assertions: RuleAssertion[] = rules.assertions ?? assertionsFor(rules, p.styles);

  const broken = JSON.parse(JSON.stringify(p.styles)) as Record<string, Record<string, string>>;
  broken.light.radius = "1.25rem"; // 明显跨档
  const results = evaluateAssertions(assertions, broken as never);
  const radiusResults = results.filter((r) => r.kind === "radius-tier");
  assert.ok(radiusResults.length >= 1);
  assert.ok(
    radiusResults.every((r) => !r.ok),
    "圆角改了但断言仍通过，说明断言没在判：" + radiusResults.map((r) => r.detail).join(", ")
  );
});

test("同输入同输出：断言是派生物，不是随机/时序相关", () => {
  const p = presets["bold-tech"];
  const a = assertionsFor(deriveRules("t", p.styles), p.styles);
  const b = assertionsFor(deriveRules("t", p.styles), p.styles);
  assert.deepEqual(a, b);
});

test("radiusTiers 的档位与断言口径一致", () => {
  assert.equal(radiusTiers(0.3).control, "sm");
  assert.equal(radiusTiers(0.45).control, "md");
  assert.equal(radiusTiers(0.8).control, "lg");
  assert.equal(radiusTiers(0.8).modal, "xl");
});
