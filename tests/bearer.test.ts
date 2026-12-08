import assert from "node:assert/strict";
import { test } from "node:test";

import { parseBearer } from "../lib/bearer";

test("缺失或空头返回 null", () => {
  assert.equal(parseBearer(null), null);
  assert.equal(parseBearer(undefined), null);
  assert.equal(parseBearer(""), null);
  assert.equal(parseBearer("   "), null);
});

test("auth-scheme 大小写不敏感（RFC 7235）", () => {
  assert.equal(parseBearer("Bearer abc123"), "abc123");
  assert.equal(parseBearer("bearer abc123"), "abc123");
  assert.equal(parseBearer("BEARER abc123"), "abc123");
});

test("多余空白与制表符被折叠，令牌本体不变", () => {
  assert.equal(parseBearer("  Bearer   token  "), "token");
  assert.equal(parseBearer("Bearer\ttoken"), "token");
});

test("非 Bearer 方案一律拒绝", () => {
  assert.equal(parseBearer("Basic dXNlcjpwYXNz"), null);
  assert.equal(parseBearer("Token abc"), null);
});

test("有方案没有令牌返回 null，而不是空串", () => {
  assert.equal(parseBearer("Bearer"), null);
  assert.equal(parseBearer("Bearer   "), null);
});
