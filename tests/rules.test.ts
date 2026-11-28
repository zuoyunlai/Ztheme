import assert from "node:assert/strict";
import test from "node:test";

import {
  RULE_RADIUS,
  RULE_SPACING,
  classifySize,
  radiusRemOf,
  spacingPxOf,
  validateRules,
} from "../cli/rules.mjs";
test("合法规则被归一化", () => {
  const out = validateRules({
    schemaVersion: 1,
    radius: { maxRem: 0.5 },
    spacing: { baseUnit: 4 },
  });
  assert.deepEqual(out.policy, { radius: { maxRem: 0.5 }, spacing: { baseUnit: 4 } });
  assert.deepEqual(out.errors, []);
  assert.deepEqual(out.warnings, []);
});

test("未知字段只警告，不报错", () => {
  const out = validateRules({ radius: { maxRem: 0.5 }, forbidden: [] });
  assert.equal(out.errors.length, 0);
  assert.ok(
    out.warnings.some((w) => w.includes("forbidden")),
    JSON.stringify(out.warnings)
  );
});

test("类型错误必须报出来", () => {
  assert.ok(validateRules({ radius: { maxRem: "半" } }).errors.length);
  assert.ok(validateRules({ spacing: { baseUnit: -4 } }).errors.length);
  assert.ok(validateRules({ spacing: { baseUnit: 2.5 } }).errors.length);
  assert.ok(validateRules({ radius: { maxRem: 0 } }).errors.length);
  assert.ok(validateRules([]).errors.length);
  assert.ok(validateRules({ radius: [] }).errors.length);
});

test("没声明的规则为 null", () => {
  assert.deepEqual(validateRules({}).policy, { radius: null, spacing: null });
});

test("schemaVersion 不认识时只警告", () => {
  const out = validateRules({ schemaVersion: 2 });
  assert.deepEqual(out.errors, []);
  assert.ok(out.warnings.some((w) => w.includes("schemaVersion")));
});

test("px 与 rem 都能换算，多值取最大，判不了的返回 null", () => {
  assert.equal(radiusRemOf("20px"), 1.25);
  assert.equal(radiusRemOf("0.5rem"), 0.5);
  assert.equal(radiusRemOf("7px_8px"), 0.5);
  assert.equal(radiusRemOf("0"), 0);
  assert.equal(radiusRemOf("calc(1rem)"), null);
  assert.equal(radiusRemOf("50%"), null);
  assert.equal(radiusRemOf("-4px"), null);
  assert.equal(radiusRemOf("1ch"), null);

  assert.equal(spacingPxOf("13px"), 13);
  assert.equal(spacingPxOf("0.8125rem"), 13);
  assert.equal(spacingPxOf("0"), 0);
  assert.equal(spacingPxOf("-13px"), null);
  assert.equal(spacingPxOf("calc(1rem+2px)"), null);
  assert.equal(spacingPxOf("1em"), null);
});

test("越界报、合规静默、无关属性不接管", () => {
  const policy = { radius: { maxRem: 0.5 }, spacing: { baseUnit: 4 } };

  const over = classifySize("rounded", "20px", policy);
  assert.equal(over.applies, true);
  assert.equal(over.ok, false);
  assert.equal(over.rule, RULE_RADIUS);
  assert.equal(over.suggestion, "rounded-lg");
  assert.ok(over.expected.includes("0.5"), over.expected);
  assert.equal(over.actual, "1.25rem");

  assert.deepEqual(classifySize("rounded", "8px", policy), { applies: true, ok: true });
  assert.deepEqual(classifySize("rounded", "0.5rem", policy), { applies: true, ok: true });
  assert.deepEqual(classifySize("shadow", "0_2px_4px_#000", policy), { applies: false });
  assert.deepEqual(classifySize("rounded", "calc(1rem)", policy), { applies: false });

  const off = classifySize("px", "13px", policy);
  assert.equal(off.applies, true);
  assert.equal(off.ok, false);
  assert.equal(off.rule, RULE_SPACING);
  assert.equal(off.suggestion, "px-3");
  assert.equal(off.actual, "13px");
  assert.ok(off.expected.includes("4"), off.expected);

  assert.deepEqual(classifySize("px", "12px", policy), { applies: true, ok: true });
  assert.deepEqual(classifySize("gap-x", "12px", policy), { applies: true, ok: true });
  assert.equal(classifySize("gap-x", "13px", policy).suggestion, "gap-x-3");
  assert.equal(classifySize("rounded-t", "20px", policy).suggestion, "rounded-t-lg");
});

test("没声明政策时不接管任何值", () => {
  const empty = { radius: null, spacing: null };
  assert.deepEqual(classifySize("rounded", "20px", empty), { applies: false });
  assert.deepEqual(classifySize("p", "13px", empty), { applies: false });
  assert.deepEqual(classifySize("p", "13px", undefined), { applies: false });
});
