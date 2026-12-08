import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PRO_UPSELL_HINT,
  PRO_UPSELL_HINT_SHORT,
  quotaExhaustedMessage,
  themeLimitMessage,
} from "../utils/pro-upsell";

test("额度用完文案带次数与升级提示", () => {
  const message = quotaExhaustedMessage(50);
  assert.ok(message.startsWith("免费额度已用完（50 次）。"));
  assert.ok(message.endsWith(PRO_UPSELL_HINT));
});

test("主题数上限文案带套数与升级提示", () => {
  const message = themeLimitMessage(3);
  assert.ok(message.startsWith("已达免费版主题数量上限（3 套）。"));
  assert.ok(message.endsWith(PRO_UPSELL_HINT));
});

test("短提示更短且同样指向定价页", () => {
  assert.ok(PRO_UPSELL_HINT_SHORT.length < PRO_UPSELL_HINT.length);
  assert.ok(PRO_UPSELL_HINT.includes("定价页"));
  assert.ok(PRO_UPSELL_HINT_SHORT.includes("定价页"));
});
