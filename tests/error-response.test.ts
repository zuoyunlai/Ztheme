import assert from "node:assert/strict";
import test from "node:test";

import { handleError, jsonError } from "../lib/error-response";
import {
  RateLimitError,
  RateLimitUnavailableError,
  SubscriptionRequiredError,
  ThemeNotFoundError,
  UnauthorizedError,
  ValidationError,
} from "../types/errors";

/**
 * 统一错误响应的契约：错误类型 → HTTP 状态 + {code,message,data,status}。
 * 这里逐类钉住映射，防止新增路由时同一类错误在不同端点返回不同状态码。
 */

test("ValidationError → 400，details 放进 data", async () => {
  const response = handleError(new ValidationError("参数无效", { field: "goal" }));
  assert.equal(response.status, 400);
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.deepEqual(await response.json(), {
    code: "VALIDATION_ERROR",
    message: "参数无效",
    data: { details: { field: "goal" } },
    status: 400,
  });
});

test("SubscriptionRequiredError → 402，data 原样透传", async () => {
  const response = handleError(
    new SubscriptionRequiredError("免费额度已用完", { requestsRemaining: 0 })
  );
  assert.equal(response.status, 402);
  assert.deepEqual(await response.json(), {
    code: "SUBSCRIPTION_REQUIRED",
    message: "免费额度已用完",
    data: { requestsRemaining: 0 },
    status: 402,
  });
});

test("ThemeNotFoundError → 404，不泄露额外数据", async () => {
  const response = handleError(new ThemeNotFoundError("主题不存在"));
  assert.equal(response.status, 404);
  // data 为 undefined：JSON 序列化后该键直接消失
  assert.deepEqual(await response.json(), {
    code: "THEME_NOT_FOUND",
    message: "主题不存在",
    status: 404,
  });
});

test("UnauthorizedError → 401", async () => {
  const response = handleError(new UnauthorizedError("未登录"));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "UNAUTHORIZED");
});

test("RateLimitError → 429，Retry-After 至少 1 秒且向上取整", async () => {
  const response = handleError(new RateLimitError(Date.now() + 4_200));
  assert.equal(response.status, 429);
  assert.equal((await response.json()).code, "RATE_LIMITED");
  const retryAfter = Number(response.headers.get("retry-after"));
  assert.ok(retryAfter >= 3 && retryAfter <= 5, `retry-after=${retryAfter}`);

  const past = handleError(new RateLimitError(Date.now() - 10_000));
  assert.equal(past.headers.get("retry-after"), "1");
});

test("RateLimitUnavailableError → 503 + 固定 Retry-After 5（不要换 IP 重试）", async () => {
  const response = handleError(new RateLimitUnavailableError());
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("retry-after"), "5");
  assert.equal((await response.json()).code, "RATE_LIMITED");
});

test("未预期异常 → 500 JSON，不把内部信息带出去", async () => {
  const response = handleError(new Error("database password is hunter2"));
  assert.equal(response.status, 500);
  assert.equal(response.headers.get("content-type"), "application/json");
  const body = (await response.json()) as { code: string; message: string };
  assert.equal(body.code, "UNKNOWN_ERROR");
  assert.equal(body.message, "服务器内部错误");
  assert.ok(!JSON.stringify(body).includes("hunter2"));
});

test("jsonError 自己产出完整的 {code,message,data,status} 与 JSON 头", async () => {
  const response = jsonError("UNKNOWN_ERROR", "出错了", { hint: 1 }, 418);
  assert.equal(response.status, 418);
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.deepEqual(await response.json(), {
    code: "UNKNOWN_ERROR",
    message: "出错了",
    data: { hint: 1 },
    status: 418,
  });
});
