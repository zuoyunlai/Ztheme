import assert from "node:assert/strict";
import { test } from "node:test";
import { getClassString } from "../lib/inspector/class-utils";

test("普通元素取 className 字符串", () => {
  const el = { className: "bg-primary text-sm" } as unknown as Element;
  assert.equal(getClassString(el), "bg-primary text-sm");
});

test("SVG 元素取 baseVal", () => {
  const el = { className: { baseVal: "fill-current" } } as unknown as Element;
  assert.equal(getClassString(el), "fill-current");
});

test("className 缺失或类型不符返回空串", () => {
  assert.equal(getClassString({} as unknown as Element), "");
  assert.equal(getClassString({ className: null } as unknown as Element), "");
});
