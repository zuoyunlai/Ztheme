import assert from "node:assert/strict";
import test from "node:test";

test("订阅接口的正常响应原样保留", async () => {
  const { parseSubscriptionStatus } = await import("../utils/subscription");

  assert.deepEqual(
    parseSubscriptionStatus({ isSubscribed: false, requestsUsed: 3, requestsRemaining: 7 }),
    { isSubscribed: false, requestsUsed: 3, requestsRemaining: 7 }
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
