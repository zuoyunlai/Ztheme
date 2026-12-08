import assert from "node:assert/strict";
import { test } from "node:test";
import {
  auditExplainSchema,
  deriveBrandSchema,
  extractedThemeSchema,
  findingsExplainSchema,
  suggestTagsSchema,
} from "../lib/ai/assist-schemas";

test("auditExplainSchema：必填 summary 与 priorities，limitations 可选", () => {
  const ok = auditExplainSchema.safeParse({
    summary: "整体良好",
    priorities: [{ token: "primary", action: "提高对比", reason: "正文可读性" }],
  });
  assert.equal(ok.success, true);
  assert.equal(auditExplainSchema.safeParse({ priorities: [] }).success, false);

  const tooMany = auditExplainSchema.safeParse({
    summary: "s",
    priorities: Array.from({ length: 6 }, () => ({ token: "t", action: "a", reason: "r" })),
  });
  assert.equal(tooMany.success, false);
});

test("findingsExplainSchema：confidence 仅限三档，items 最多 40 条", () => {
  const item = (confidence: string) => ({
    rule: "r",
    explanation: "e",
    suggestion: "s",
    confidence,
  });
  assert.equal(
    findingsExplainSchema.safeParse({ summary: "s", items: [item("high")] }).success,
    true
  );
  assert.equal(
    findingsExplainSchema.safeParse({ summary: "s", items: [item("certain")] }).success,
    false
  );
  assert.equal(
    findingsExplainSchema.safeParse({
      summary: "s",
      items: Array.from({ length: 41 }, () => item("low")),
    }).success,
    false
  );
});

test("extractedThemeSchema：light/dark 为字符串映射，note 可选", () => {
  assert.equal(
    extractedThemeSchema.safeParse({ light: { primary: "#fff" }, dark: {} }).success,
    true
  );
  assert.equal(
    extractedThemeSchema.safeParse({ light: { primary: 123 }, dark: {} }).success,
    false
  );
  assert.equal(extractedThemeSchema.safeParse({ light: {} }).success, false);
});

test("suggestTagsSchema：最多 3 个标签，summary 不超过 160 字", () => {
  assert.equal(suggestTagsSchema.safeParse({ tags: ["a", "b", "c"], summary: "s" }).success, true);
  assert.equal(
    suggestTagsSchema.safeParse({ tags: ["a", "b", "c", "d"], summary: "s" }).success,
    false
  );
  assert.equal(
    suggestTagsSchema.safeParse({ tags: [], summary: "x".repeat(161) }).success,
    false
  );
});

test("deriveBrandSchema：结构与提取主题一致，note 上限 300", () => {
  assert.equal(deriveBrandSchema.safeParse({ light: { primary: "#000" }, dark: {} }).success, true);
  assert.equal(
    deriveBrandSchema.safeParse({
      light: {},
      dark: {},
      note: "x".repeat(301),
    }).success,
    false
  );
});
