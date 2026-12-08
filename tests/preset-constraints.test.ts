import assert from "node:assert/strict";
import { test } from "node:test";
import { ruleConstraints } from "../utils/preset-constraints";
import type { PresetRuleEntry } from "../utils/preset-rules";

const BASE_RULES: PresetRuleEntry = {
  intent: "测试规则",
  radius: { control: "sm", card: "md", modal: "lg" },
  type: { headingWeight: "600", bodyWeight: "400", tracking: "normal" },
  elevation: [],
  rhythm: { baseUnit: 4, sectionGap: [8] },
  advisory: ["建议保持留白", "正文不超过 16px"],
};

const STYLES = {
  light: { radius: "1rem", background: "oklch(1 0 0)", tracking: "normal" },
  dark: { background: "oklch(0.1 0 0)" },
};

test("派生路径：hard 约束在前（三档圆角/字距/底色），advisory 在后", () => {
  const constraints = ruleConstraints(BASE_RULES, STYLES);
  const levels = constraints.map((c) => c.level);
  const firstAdvisory = levels.indexOf("advisory");
  assert.ok(firstAdvisory > 0);
  assert.ok(levels.slice(0, firstAdvisory).every((level) => level === "hard"));
  assert.equal(levels.slice(firstAdvisory).filter((level) => level === "hard").length, 0);
  const kinds = constraints.filter((c) => c.level === "hard").map((c) => c.kind);
  assert.equal(kinds.filter((kind) => kind === "radius-tier").length, 3);
  assert.ok(kinds.includes("tracking"));
  assert.ok(kinds.includes("dark-surface"));
  assert.ok(kinds.includes("light-surface"));
  assert.deepEqual(
    constraints.filter((c) => c.level === "advisory").map((c) => c.text),
    BASE_RULES.advisory
  );
});

test("显式断言优先于派生：只保留人工断言", () => {
  const constraints = ruleConstraints(
    { ...BASE_RULES, assertions: [{ kind: "tracking", expect: "tight" }] },
    STYLES
  );
  const hard = constraints.filter((c) => c.level === "hard");
  assert.equal(hard.length, 1);
  assert.equal(hard[0]?.kind, "tracking");
  assert.ok(hard[0]?.text.includes("tight"));
});

test("advisory 为空时只输出 hard 约束", () => {
  const constraints = ruleConstraints({ ...BASE_RULES, advisory: [] }, STYLES);
  assert.ok(constraints.length > 0);
  assert.ok(constraints.every((c) => c.level === "hard"));
});
