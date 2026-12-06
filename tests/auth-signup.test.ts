import assert from "node:assert/strict";
import test from "node:test";

import { passwordSignupPolicy } from "../lib/auth-signup";

test("生产默认关闭邮箱密码注册", () => {
  const policy = passwordSignupPolicy({
    nodeEnv: "production",
    emailConfigured: false,
  });
  assert.deepEqual(policy, { enabled: false, requireEmailVerification: false });
});

test("生产显式开启但没配邮件服务：仍然关闭", () => {
  const policy = passwordSignupPolicy({
    nodeEnv: "production",
    allowPasswordSignup: "1",
    emailConfigured: false,
  });
  assert.equal(policy.enabled, false);
});

test("生产开启且已配邮件：允许注册并强制邮箱验证", () => {
  const policy = passwordSignupPolicy({
    nodeEnv: "production",
    allowPasswordSignup: "1",
    emailConfigured: true,
  });
  assert.deepEqual(policy, { enabled: true, requireEmailVerification: true });
});

test("开发默认允许注册且免验证", () => {
  const policy = passwordSignupPolicy({
    nodeEnv: "development",
    emailConfigured: false,
  });
  assert.deepEqual(policy, { enabled: true, requireEmailVerification: false });
});

test("开发显式要求验证但没有邮件服务：回落为免验证", () => {
  const policy = passwordSignupPolicy({
    nodeEnv: "development",
    requireEmailVerification: "1",
    emailConfigured: false,
  });
  assert.equal(policy.requireEmailVerification, false);
});

test("开发显式要求验证且已配邮件：启用验证", () => {
  const policy = passwordSignupPolicy({
    nodeEnv: "development",
    requireEmailVerification: "1",
    emailConfigured: true,
  });
  assert.equal(policy.requireEmailVerification, true);
});
