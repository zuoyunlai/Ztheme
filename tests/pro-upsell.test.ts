import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PRO_UPSELL_HINT,
  PRO_UPSELL_HINT_SHORT,
  pointsInsufficientMessage,
  quotaExhaustedMessage,
} from "../utils/pro-upsell";

test("额度用完文案带次数并指向定价页", () => {
  const message = quotaExhaustedMessage(50);
  assert.ok(message.startsWith("免费额度已用完（50 次）。"));
  assert.ok(message.endsWith(PRO_UPSELL_HINT));
});

test("积分不足文案带所需积分、功能名与定价页入口", () => {
  const message = pointsInsufficientMessage(10, "生成主题");
  assert.ok(message.includes("10 积分"));
  assert.ok(message.includes("生成主题"));
  assert.ok(message.includes("定价页"));
});

test("短提示更短且同样指向定价页", () => {
  assert.ok(PRO_UPSELL_HINT_SHORT.length < PRO_UPSELL_HINT.length);
  assert.ok(PRO_UPSELL_HINT.includes("定价页"));
  assert.ok(PRO_UPSELL_HINT_SHORT.includes("定价页"));
});
