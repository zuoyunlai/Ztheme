import assert from "node:assert/strict";
import test from "node:test";

test("订阅接口的正常响应原样保留", async () => {
  const { parseSubscriptionStatus } = await import("../utils/subscription");

  assert.deepEqual(
    parseSubscriptionStatus({ isSubscribed: false, requestsUsed: 3, requestsRemaining: 7 }),
    {
      isSubscribed: false,
      requestsUsed: 3,
      requestsRemaining: 7,
      byFeature: undefined,
    }
  );
});

test("Pro 用户的 Infinity 经 JSON 变成 null，读回时还原为不限", async () => {
  const { parseSubscriptionStatus } = await import("../utils/subscription");

  const status = parseSubscriptionStatus({
    isSubscribed: true,
    requestsUsed: 20,
    requestsRemaining: null,
  });
  assert.equal(status.requestsRemaining, Infinity);
});

test("500 的 {error} 不能被当成可用额度", async () => {
  const { parseSubscriptionStatus } = await import("../utils/subscription");

  for (const payload of [
    { error: "Internal Server Error" },
    {},
    { isSubscribed: "false", requestsUsed: 0, requestsRemaining: 1 },
  ]) {
    assert.throws(() => parseSubscriptionStatus(payload), JSON.stringify(payload));
  }
});

test("按功能的额度明细会被保留下来（分档额度要靠它按功能判定）", async () => {
  const { parseSubscriptionStatus } = await import("../utils/subscription");

  const status = parseSubscriptionStatus({
    isSubscribed: false,
    requestsUsed: 2,
    requestsRemaining: 1,
    byFeature: {
      "generate-theme": { used: 2, limit: 3, remaining: 1 },
      "enhance-prompt": { used: 0, limit: 1, remaining: 1 },
    },
  });

  assert.equal(status.byFeature?.["generate-theme"].remaining, 1);
  assert.equal(status.byFeature?.["enhance-prompt"].remaining, 1);
});

test("明细形状不对时整份丢弃，不返回半个数字", async () => {
  const { parseSubscriptionStatus } = await import("../utils/subscription");

  const status = parseSubscriptionStatus({
    isSubscribed: false,
    requestsUsed: 0,
    requestsRemaining: 3,
    byFeature: {
      "generate-theme": { used: 0, limit: "3", remaining: 3 },
      "enhance-prompt": { used: 0, limit: 1, remaining: 1 },
    },
  });

  assert.equal(status.byFeature?.["generate-theme"], undefined);
  assert.equal(status.byFeature?.["enhance-prompt"]?.remaining, 1);
});
