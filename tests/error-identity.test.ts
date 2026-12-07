import assert from "node:assert/strict";
import test from "node:test";

import {
  isRateLimit,
  isRateLimitUnavailable,
  isSubscriptionRequired,
  isThemeNotFound,
  isUnauthorized,
  isValidationError,
} from "../lib/error-identity";
import {
  RateLimitError,
  RateLimitUnavailableError,
  SubscriptionRequiredError,
  ThemeNotFoundError,
  UnauthorizedError,
  ValidationError,
} from "../types/errors";

test("真实实例全部命中", () => {
  assert.equal(isThemeNotFound(new ThemeNotFoundError()), true);
  assert.equal(isUnauthorized(new UnauthorizedError()), true);
  assert.equal(isValidationError(new ValidationError("bad")), true);
  assert.equal(isSubscriptionRequired(new SubscriptionRequiredError()), true);
  assert.equal(isRateLimit(new RateLimitError(Date.now() + 1000)), true);
  assert.equal(isRateLimitUnavailable(new RateLimitUnavailableError()), true);
});

test("跨 bundle 的同类异身份按名称兜底", () => {
  // 模拟服务端模块被打进多个 bundle：类身份不同，但构造函数写入的 name 相同。
  const foreignNotFound = Object.assign(new Error("Theme not found"), {
    name: "ThemeNotFoundError",
  });
  assert.equal(isThemeNotFound(foreignNotFound), true);
  assert.equal(isUnauthorized(foreignNotFound), false);
  assert.equal(isThemeNotFound({ name: "ThemeNotFoundError" }), false, "不是 Error 不猜");
});

test("类名与判型字面量保持同步", () => {
  assert.equal(ThemeNotFoundError.name, "ThemeNotFoundError");
  assert.equal(UnauthorizedError.name, "UnauthorizedError");
  assert.equal(ValidationError.name, "ValidationError");
  assert.equal(SubscriptionRequiredError.name, "SubscriptionRequiredError");
  assert.equal(RateLimitError.name, "RateLimitError");
  assert.equal(RateLimitUnavailableError.name, "RateLimitUnavailableError");
});
