import assert from "node:assert/strict";
import { test } from "node:test";
import {
  toChineseAuthError,
  toChineseAuthErrorFromUnknown,
} from "../lib/auth-messages";

const FALLBACK = "操作失败，请稍后重试";

test("依据 code 匹配：invalid_credentials 映射为邮箱或密码不正确", () => {
  assert.equal(toChineseAuthError({ code: "invalid_credentials" }), "邮箱或密码不正确");
});

test("依据 message 匹配：大小写不敏感", () => {
  assert.equal(
    toChineseAuthError({ message: "Invalid Email Or Password" }),
    "邮箱或密码不正确"
  );
  assert.equal(toChineseAuthError({ message: "User already exists" }), "该邮箱已注册，请直接登录");
  assert.equal(toChineseAuthError({ message: "Password too short" }), "密码太短，至少需要 8 位");
  assert.equal(toChineseAuthError({ message: "Invalid email" }), "邮箱格式不正确");
  assert.equal(toChineseAuthError({ message: "Email not verified" }), "邮箱尚未验证");
});

test("验证邮件、邀请码、限流、未注册、来源与网络各有专属文案", () => {
  assert.equal(
    toChineseAuthError({ message: "Failed to send verification email" }),
    "验证邮件发送失败，请联系管理员或稍后重试"
  );
  assert.equal(toChineseAuthError({ message: "invalid invite code" }), "邀请码无效或已过期");
  assert.equal(toChineseAuthError({ message: "Rate limit exceeded" }), "操作过于频繁，请稍后再试");
  assert.equal(toChineseAuthError({ message: "User not found" }), "该邮箱尚未注册，请先创建账号");
  assert.equal(
    toChineseAuthError({ message: "Missing or null Origin" }),
    "当前访问地址不被允许，请用本站地址访问"
  );
  assert.equal(toChineseAuthError({ message: "fetch failed" }), "网络异常，请稍后重试");
});

test("空输入返回兜底文案，不读 code/message 的空串", () => {
  assert.equal(toChineseAuthError(null), FALLBACK);
  assert.equal(toChineseAuthError(undefined), FALLBACK);
  assert.equal(toChineseAuthError({}), FALLBACK);
  assert.equal(toChineseAuthError({ code: "", message: "   " }), FALLBACK);
});

test("自定义兜底文案生效", () => {
  assert.equal(toChineseAuthError({ message: "unrecognized" }, "自定义兜底"), "自定义兜底");
  assert.equal(toChineseAuthError(null, "自定义兜底"), "自定义兜底");
});

test("未匹配文案在非生产环境打日志、匹配时不打", () => {
  const originalWarn = console.warn;
  const warned: unknown[][] = [];
  console.warn = (...args: unknown[]) => warned.push(args);
  try {
    toChineseAuthError({ message: "something strange" });
    assert.equal(warned.length, 1);
    assert.ok(String(warned[0]?.[1]).includes("something strange"));
    toChineseAuthError({ message: "User not found" });
    assert.equal(warned.length, 1);
  } finally {
    console.warn = originalWarn;
  }
});

test("toChineseAuthErrorFromUnknown：Error 取 message，非 Error 走兜底", () => {
  assert.equal(toChineseAuthErrorFromUnknown(new Error("Invalid email")), "邮箱格式不正确");
  assert.equal(toChineseAuthErrorFromUnknown("Invalid email"), FALLBACK);
  assert.equal(toChineseAuthErrorFromUnknown({ message: "Invalid email" }), FALLBACK);
  assert.equal(toChineseAuthErrorFromUnknown(null), FALLBACK);
});
