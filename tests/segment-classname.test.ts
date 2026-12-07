import assert from "node:assert/strict";
import test from "node:test";

import { segmentClassName } from "../lib/inspector/segment-classname";

/**
 * inspector 把点击到的 class 拆成「变体选择器 / 前缀 / 值 / 透明度」四段，
 * 用于在面板里展示与高亮。纯字符串解析，不依赖 DOM。
 */

test("普通工具类：前缀 + 值", () => {
  assert.deepEqual(segmentClassName("bg-primary"), {
    selector: null,
    prefix: "bg",
    value: "primary",
    opacity: null,
  });
});

test("变体选择器（含多段与伪类）被剥离", () => {
  assert.deepEqual(segmentClassName("hover:bg-primary"), {
    selector: "hover",
    prefix: "bg",
    value: "primary",
    opacity: null,
  });
  assert.deepEqual(segmentClassName("sm:focus-visible:ring-2"), {
    selector: "sm:focus-visible",
    prefix: "ring",
    value: "2",
    opacity: null,
  });
});

test("data-* 变体后面仍能拆出前缀与值", () => {
  assert.deepEqual(segmentClassName("data-[state=open]:bg-card"), {
    selector: "data-[state=open]",
    prefix: "bg",
    value: "card",
    opacity: null,
  });
});

test("透明度修饰符单独成段，不混进值", () => {
  assert.deepEqual(segmentClassName("focus-visible:ring-2/50"), {
    selector: "focus-visible",
    prefix: "ring",
    value: "2",
    opacity: "50",
  });
});

test("无前缀类（如 flex）整体作为前缀，值留空", () => {
  assert.deepEqual(segmentClassName("flex"), {
    selector: null,
    prefix: "flex",
    value: null,
    opacity: null,
  });
});

test("值里带连字符时只按第一个连字符拆一次", () => {
  assert.deepEqual(segmentClassName("font-sans-serif"), {
    selector: null,
    prefix: "font",
    value: "sans-serif",
    opacity: null,
  });
});

test("透明度修饰符也可以出现在无前缀类上", () => {
  assert.deepEqual(segmentClassName("card/80"), {
    selector: null,
    prefix: "card",
    value: null,
    opacity: "80",
  });
});
