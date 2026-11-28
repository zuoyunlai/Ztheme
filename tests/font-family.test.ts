import assert from "node:assert/strict";
import test from "node:test";

import { buildFontFamily } from "../utils/fonts";
import { analyzeCjk } from "../utils/cjk-check";

test("拉丁无衬线字体选择后仍保留中文回退", () => {
  const stack = buildFontFamily("Inter", "sans-serif");
  assert.ok(stack.startsWith("Inter"), stack);
  assert.ok(stack.includes("PingFang SC"), stack);

  const report = analyzeCjk({
    light: {
      "font-sans": stack,
      "font-serif": buildFontFamily("Lora", "serif"),
    },
  });
  assert.equal(report.ok, true, JSON.stringify(report.checks));
});

test("拉丁衬线字体补的是衬线中文回退，不是雅黑", () => {
  const stack = buildFontFamily("Lora", "serif");
  assert.ok(stack.includes("Songti SC"), stack);
  assert.ok(!stack.includes("PingFang SC"), stack);
});

test("选中文本家族时不重复追加", () => {
  const stack = buildFontFamily("Noto Sans SC", "sans-serif");
  assert.equal((stack.match(/Noto Sans SC/g) ?? []).length, 1, stack);
  assert.ok(stack.includes("PingFang SC"), stack);
});

test("等宽字体不追加中文回退", () => {
  const stack = buildFontFamily("JetBrains Mono", "monospace");
  assert.ok(!stack.includes("PingFang SC"), stack);
  assert.ok(!stack.includes("Songti SC"), stack);
});
