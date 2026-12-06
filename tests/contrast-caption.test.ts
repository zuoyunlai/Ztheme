import assert from "node:assert/strict";
import test from "node:test";

import { formatContrastCaption } from "../utils/ai/contrast-caption";
import { PRESET_CHECKS } from "../utils/preset-rules";

test("全部达标时给一条肯定句，并带上配对数量", () => {
  const c = formatContrastCaption({ fails: [], warns: [], unknown: [] });
  assert.ok(c);
  assert.equal(c.tone, "ok");
  // 配对数量随契约变化（2026-12-06 起是 15 组），这里断言的是「真源里的数量」而不是字面量
  assert.match(c.text, new RegExp("^对比度：" + PRESET_CHECKS.pairs.length + " 组配对全部达标$"));
});

test("有失败项时给 warn，并附上第一条明细", () => {
  const c = formatContrastCaption({
    fails: ["light primary/primary-foreground=2.95 < 2.6"],
    warns: [],
    unknown: [],
  });
  assert.ok(c);
  assert.equal(c.tone, "warn");
  assert.ok(c.text.includes("1 项建议修"), c.text);
  assert.ok(c.text.includes("2.95"), c.text);
});

test("边界与无法判定分别计数，不混成「失败」", () => {
  const c = formatContrastCaption({
    fails: [],
    warns: ["dark secondary/secondary-foreground=2.94（2.6–3 边界）"],
    unknown: ["light card/card-foreground（半透明）"],
  });
  assert.ok(c);
  assert.equal(c.tone, "warn");
  assert.ok(c.text.includes("1 项在边界"), c.text);
  assert.ok(c.text.includes("1 项无法判定"), c.text);
  assert.ok(!c.text.includes("建议修"), c.text);
});

test("没有报告时返回 null（旧消息、或模型没走工具）", () => {
  assert.equal(formatContrastCaption(null), null);
  assert.equal(formatContrastCaption(undefined), null);
});
