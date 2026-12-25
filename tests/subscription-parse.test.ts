import assert from "node:assert/strict";
import { test } from "node:test";

import {
  AI_CREDIT_FEATURES,
  FREE_SUB_FEATURES,
  parseSubscriptionStatus,
} from "../utils/subscription";

test("合法响应收窄为订阅状态", () => {
  const parsed = parseSubscriptionStatus({
    isSubscribed: false,
    requestsUsed: 2,
    requestsRemaining: 3,
    byFeature: { "generate-theme": { used: 1, limit: 3, remaining: 2 } },
  });

  assert.deepEqual(parsed, {
    isSubscribed: false,
    requestsUsed: 2,
    requestsRemaining: 3,
    byFeature: { "generate-theme": { used: 1, limit: 3, remaining: 2 } },
  });
});

test("Pro 的 Infinity 经 JSON 变成 null，读回还原为不限", () => {
  const parsed = parseSubscriptionStatus({
    isSubscribed: true,
    requestsUsed: 9,
    requestsRemaining: null,
  });

  assert.equal(parsed.requestsRemaining, Infinity);
});

test("形状不对直接抛错，避免 undefined 额度被当成放行", () => {
  for (const payload of [
    null,
    "oops",
    {},
    { isSubscribed: "yes", requestsUsed: 1, requestsRemaining: 1 },
    { isSubscribed: true, requestsUsed: "1", requestsRemaining: 1 },
    { isSubscribed: true, requestsUsed: 1, requestsRemaining: "1" },
  ]) {
    assert.throws(() => parseSubscriptionStatus(payload), /订阅状态格式异常/);
  }
});

test("byFeature 只保留完整条目，整份无效时丢弃", () => {
  const parsed = parseSubscriptionStatus({
    isSubscribed: false,
    requestsUsed: 0,
    requestsRemaining: 1,
    byFeature: {
      good: { used: 1, limit: 2, remaining: 1 },
      missing: { used: 1, limit: 2 },
      extra: "nope",
    },
  });
  assert.deepEqual(parsed.byFeature, { good: { used: 1, limit: 2, remaining: 1 } });

  const empty = parseSubscriptionStatus({
    isSubscribed: false,
    requestsUsed: 0,
    requestsRemaining: 1,
    byFeature: { broken: { used: "1" } },
  });
  assert.equal(empty.byFeature, undefined);
});

test("权益清单与实现约定一致：主题不限量、积分包说明完整", () => {
  assert.ok(FREE_SUB_FEATURES.some((feature) => feature.description.includes("保存与分享主题不限量")));
  assert.ok(FREE_SUB_FEATURES.some((feature) => feature.description.includes("AI 生成主题免费")));
  assert.equal(AI_CREDIT_FEATURES.length, 5);
  for (const feature of [...FREE_SUB_FEATURES, ...AI_CREDIT_FEATURES]) {
    assert.ok(feature.description.trim().length > 0);
  }
});
