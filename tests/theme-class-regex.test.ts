import assert from "node:assert/strict";
import { test } from "node:test";
import { THEME_CLASS_REGEX } from "../hooks/use-theme-inspector-regex";

test("匹配颜色工具的常用前缀", () => {
  for (const className of ["bg-primary", "text-card", "border-secondary", "ring-ring", "fill-chart-1", "stroke-sidebar"]) {
    assert.ok(THEME_CLASS_REGEX.test(className), className);
  }
});

test("变体前缀不影响匹配，返回的是工具类本身", () => {
  const match = "hover:bg-primary".match(THEME_CLASS_REGEX);
  assert.equal(match?.[0], "bg-primary");
  assert.equal("sm:focus-visible:text-accent".match(THEME_CLASS_REGEX)?.[0], "text-accent");
});

test("优先匹配更长的令牌：primary-foreground 不被截成 primary", () => {
  assert.equal(
    "text-primary-foreground".match(THEME_CLASS_REGEX)?.[0],
    "text-primary-foreground"
  );
});

test("带不透明度修饰符可匹配，未知令牌与排版类不匹配", () => {
  assert.ok(THEME_CLASS_REGEX.test("bg-card/80"));
  assert.equal(THEME_CLASS_REGEX.test("bg-unknown"), false);
  assert.equal(THEME_CLASS_REGEX.test("text-sm"), false);
  assert.equal(THEME_CLASS_REGEX.test("font-sans"), false);
  assert.equal(THEME_CLASS_REGEX.test("shadow-md"), false);
});

test("正则不带 g 标志，重复 test 结果稳定", () => {
  assert.equal(THEME_CLASS_REGEX.global, false);
  assert.equal(THEME_CLASS_REGEX.test("bg-primary"), true);
  assert.equal(THEME_CLASS_REGEX.test("bg-primary"), true);
});
