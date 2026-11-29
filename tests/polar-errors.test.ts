import assert from "node:assert/strict";
import test from "node:test";

import { isPolarConfigured, isPolarNotFound } from "../lib/polar";

test("只把 404 / ResourceNotFound 视为可忽略的 Polar 错误", () => {
  assert.equal(isPolarNotFound({ name: "ResourceNotFound" }), true);
  assert.equal(isPolarNotFound({ statusCode: 404 }), true);
  assert.equal(isPolarNotFound({ name: "SDKError", statusCode: 500 }), false);
  assert.equal(isPolarNotFound({ statusCode: 401 }), false);
  assert.equal(isPolarNotFound(new Error("network down")), false);
  assert.equal(isPolarNotFound(null), false);
});

test("未配置 POLAR_ACCESS_TOKEN 时不调用 Polar", () => {
  const previous = process.env.POLAR_ACCESS_TOKEN;
  const other = process.env.POLAR_WEBHOOK_SECRET;
  delete process.env.POLAR_ACCESS_TOKEN;
  delete process.env.POLAR_WEBHOOK_SECRET;
  assert.equal(isPolarConfigured(), false);

  process.env.POLAR_WEBHOOK_SECRET = "whsec_test";
  assert.equal(isPolarConfigured(), false, "只有 webhook secret 仍无法调用客户 API");

  process.env.POLAR_ACCESS_TOKEN = "polar_test_token";
  assert.equal(isPolarConfigured(), true);

  if (other === undefined) delete process.env.POLAR_WEBHOOK_SECRET;
  else process.env.POLAR_WEBHOOK_SECRET = other;
  if (previous === undefined) delete process.env.POLAR_ACCESS_TOKEN;
  else process.env.POLAR_ACCESS_TOKEN = previous;
});
