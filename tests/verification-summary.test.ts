import assert from "node:assert/strict";
import test from "node:test";

import { describeVerification } from "../utils/verification-summary";
import type { VerificationReport } from "../utils/theme-verified";

const cjkOk = {
  ok: true,
  checks: [
    { name: "cjk-sans", ok: true, detail: "font-sans 含无衬线中文回退" },
    { name: "cjk-serif", ok: true, detail: "font-serif 含衬线中文回退" },
  ],
};

function report(overrides: Partial<VerificationReport> = {}): VerificationReport {
  return {
    ok: true,
    contrast: { ok: true, fails: [], unknown: [], accepted: [], expired: [] },
    rules: { ok: true, failed: [], basis: "derived" },
    cjk: cjkOk,
    ...overrides,
  };
}

test("三项都通过时摘要为通过，并如实说明规则是派生的", () => {
  const summary = describeVerification(report());
  assert.equal(summary.ok, true);
  assert.deepEqual(
    summary.checks.map((check) => check.id),
    ["contrast", "rules", "cjk"]
  );
  assert.deepEqual(
    summary.checks.map((check) => check.label),
    ["对比度", "规则", "CJK"]
  );
  assert.ok(summary.checks.every((check) => check.ok));
  const rules = summary.checks.find((check) => check.id === "rules");
  assert.ok(rules?.details.some((detail) => detail.includes("派生")));
});

test("对比度失败与无法解析分开列出，都算未通过", () => {
  const summary = describeVerification(
    report({
      ok: false,
      contrast: {
        ok: false,
        fails: ["light background/foreground=3.10 < 4.5（正文级）"],
        unknown: ["dark card/card-foreground（无法解析的颜色）"],
        accepted: [],
        expired: [],
      },
    })
  );
  assert.equal(summary.ok, false);
  const contrast = summary.checks.find((check) => check.id === "contrast");
  assert.equal(contrast?.ok, false);
  assert.ok(contrast?.details.some((detail) => detail.includes("background/foreground")));
  assert.ok(contrast?.details.some((detail) => detail.includes("无法解析")));
});

test("规则失败逐条列出断言", () => {
  const summary = describeVerification(
    report({
      ok: false,
      rules: { ok: false, failed: ["primary 与 background 的明度差"], basis: "curated" },
    })
  );
  const rules = summary.checks.find((check) => check.id === "rules");
  assert.equal(rules?.ok, false);
  assert.ok(rules?.details.some((detail) => detail.includes("primary")));
  assert.ok(!rules?.details.some((detail) => detail.includes("派生")));
});

test("CJK 失败时透传具体字体栈，而不是只说一句不通过", () => {
  const summary = describeVerification(
    report({
      ok: false,
      cjk: {
        ok: false,
        checks: [
          {
            name: "cjk-sans",
            ok: false,
            detail:
              "font-sans 是 sans 栈，但没有同类中文回退，中文会落到系统默认字体：Inter, sans-serif",
          },
          { name: "cjk-serif", ok: true, detail: "font-serif 含衬线中文回退" },
        ],
      },
    })
  );
  const cjk = summary.checks.find((check) => check.id === "cjk");
  assert.equal(cjk?.ok, false);
  assert.ok(cjk?.details.some((detail) => detail.includes("Inter, sans-serif")));
  assert.ok(!cjk?.details.some((detail) => detail.includes("含衬线中文回退")));
});
