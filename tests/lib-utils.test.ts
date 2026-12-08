import assert from "node:assert/strict";
import { test } from "node:test";
import { cn, isDeepEqual } from "../lib/utils";

test("cn 拼接条件类名并过滤假值", () => {
  assert.equal(cn("px-2", false && "hidden", ["text-sm", { "font-bold": true }]), "px-2 text-sm font-bold");
});

test("cn 让后出现的同类工具类覆盖前者", () => {
  assert.equal(cn("px-2 py-1", "px-4"), "py-1 px-4");
  assert.equal(cn("text-sm", "text-lg"), "text-lg");
});

test("isDeepEqual 比较嵌套结构", () => {
  assert.equal(isDeepEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }), true);
  assert.equal(isDeepEqual({ a: 1 }, { a: 2 }), false);
  assert.equal(isDeepEqual([1, 2], [1, 2, 3]), false);
  assert.equal(isDeepEqual(null, undefined), false);
});
