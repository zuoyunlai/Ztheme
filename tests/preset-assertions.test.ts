import assert from "node:assert/strict";
import test from "node:test";

import {
  assertionsFor,
  deriveRules,
  evaluateAssertions,
  getPresetRules,
  PRESET_RULES,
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
    const p = presets[slug]!;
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
  const p = presets[slug]!;
  const { rules } = getPresetRules(slug, p.label ?? slug, p.styles);
  const assertions: RuleAssertion[] = rules.assertions ?? assertionsFor(rules, p.styles);

  const broken = JSON.parse(JSON.stringify(p.styles)) as Record<string, Record<string, string>>;
  broken.light!.radius = "1.25rem"; // 明显跨档
  const results = evaluateAssertions(assertions, broken as never);
  const radiusResults = results.filter((r) => r.kind === "radius-tier");
  assert.ok(radiusResults.length >= 1);
  assert.ok(
    radiusResults.every((r) => !r.ok),
    "圆角改了但断言仍通过，说明断言没在判：" + radiusResults.map((r) => r.detail).join(", ")
  );
});

test("同输入同输出：断言是派生物，不是随机/时序相关", () => {
  const p = presets["bold-tech"]!;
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

test("人工规则自带显式断言，且能在令牌漂移时独立失败", () => {
  const curated = Object.keys(PRESET_RULES);
  assert.ok(curated.length >= 3, "人工规则应至少 3 套");
  for (const slug of curated) {
    const rule = PRESET_RULES[slug]!;
    assert.ok(rule.assertions && rule.assertions.length >= 4, slug + " 缺少显式断言");
    const p = presets[slug]!;
    const actual = evaluateAssertions(rule.assertions!, p.styles);
    assert.ok(
      actual.every((r) => r.ok),
      slug +
        " 的显式断言未全部通过：" +
        actual
          .filter((r) => !r.ok)
          .map((r) => r.detail)
          .join("；")
    );

    // 独立性的证据：把圆角改动到明显跨档，断言必须失败
    const broken = JSON.parse(JSON.stringify(p.styles)) as {
      light: Record<string, string>;
      dark: Record<string, string>;
    };
    broken.light.radius = "1.25rem";
    const after = evaluateAssertions(rule.assertions!, broken as never);
    assert.ok(
      after.some((r) => !r.ok),
      slug + " 在圆角漂移后仍全绿，说明断言只是令牌的回声"
    );
  }
});

test("人工规则的圆角档位与 radius 数值一致（modal 也不许例外）", () => {
  for (const slug of Object.keys(PRESET_RULES)) {
    const rule = PRESET_RULES[slug]!;
    const styles = presets[slug]!.styles as unknown as {
      light?: Record<string, string>;
      dark?: Record<string, string>;
    };
    const raw = styles.light?.radius ?? styles.dark?.radius ?? "";
    const radiusRem = parseFloat(raw);
    const tiers = radiusTiers(radiusRem);
    assert.equal(rule.radius.control, tiers.control, slug + " control 档位与 radius 不一致");
    assert.equal(rule.radius.card, tiers.card, slug + " card 档位与 radius 不一致");
    assert.equal(rule.radius.modal, tiers.modal, slug + " modal 档位与 radius 不一致");
  }
});

test("百分比 oklch 与 0..1 写法等价：10% 判深底，不能把 10 当成明度", () => {
  const styles = {
    light: { background: "oklch(99% 0 0)" },
    dark: { background: "oklch(10% 0 0)" },
  };
  const rules = deriveRules("percent", styles as never);
  assert.match(rules.intent, /深色模式为深底/);

  const assertions = assertionsFor(rules, styles as never);
  assert.deepEqual(
    assertions.find((a) => a.kind === "dark-surface"),
    { kind: "dark-surface", expect: "dark" }
  );
  assert.deepEqual(
    assertions.find((a) => a.kind === "light-surface"),
    { kind: "light-surface", expect: "white-ish" }
  );

  const results = evaluateAssertions(assertions, styles as never);
  const darkSurface = results.find((r) => r.kind === "dark-surface");
  assert.ok(darkSurface);
  assert.match(darkSurface.detail, /L≈0\.10/);
  const lightSurface = results.find((r) => r.kind === "light-surface");
  assert.ok(lightSurface);
  assert.match(lightSurface.detail, /L≈0\.99/);
});

test("font-category 断言按字体栈自身的通用族判定", () => {
  const assertions: RuleAssertion[] = [
    { kind: "font-category", token: "font-sans", expect: "sans" },
    { kind: "font-category", token: "font-serif", expect: "serif" },
  ];
  const okStyles = {
    light: { "font-sans": "Inter, sans-serif", "font-serif": "Lora, serif" },
    dark: {},
  };
  assert.ok(evaluateAssertions(assertions, okStyles as never).every((r) => r.ok));

  const swapped = {
    light: { "font-sans": "Lora, serif", "font-serif": "Inter, sans-serif" },
    dark: {},
  };
  const results = evaluateAssertions(assertions, swapped as never);
  assert.ok(
    results.every((r) => !r.ok),
    "字体类别互换后断言仍通过，说明没有按通用族判"
  );
});
