import assert from "node:assert/strict";
import test from "node:test";

import {
  dedupeFamilies,
  firstConcreteFamily,
  firstFamily,
  formatStack,
  isAbstractFamily,
  isGenericFamily,
  parseStack,
} from "../utils/fonts/stack";
import { withCjkStack } from "../utils/preset-fonts";

test("parseStack 去引号、去空白项、保持顺序", () => {
  assert.deepEqual(parseStack(` Inter , "Noto Sans SC" ,, ui-sans-serif `), [
    "Inter",
    "Noto Sans SC",
    "ui-sans-serif",
  ]);
  assert.deepEqual(parseStack(""), []);
  assert.deepEqual(parseStack(null), []);
  assert.deepEqual(parseStack(42), []);
  assert.equal(firstFamily(` 'Inter', sans-serif `), "Inter");
});

test("firstConcreteFamily 跳过抽象族与 UI 关键字，继续往后找", () => {
  // 旧实现只看栈首项：ui-serif 开头时整条栈被当成"没有具体家族"。
  assert.equal(firstConcreteFamily("ui-serif, Georgia, Cambria, serif"), "Georgia");
  assert.equal(firstConcreteFamily("system-ui, -apple-system, Inter"), "-apple-system");
  assert.equal(firstConcreteFamily("ui-serif, serif"), null);
});

test("抽象族与 UI 关键字分属两个集合", () => {
  for (const family of ["serif", "sans-serif", "monospace", "cursive", "fantasy"]) {
    assert.equal(isAbstractFamily(family), true, family);
  }
  for (const family of ["system-ui", "ui-sans-serif", "ui-serif"]) {
    assert.equal(isAbstractFamily(family), false, family);
    assert.equal(isGenericFamily(family), true, family);
  }
});

test("withCjkStack 保留 UI 关键字的位置（回归：不能把 system-ui 当抽象族剥掉）", () => {
  const stack = withCjkStack("Inter, ui-sans-serif, system-ui, sans-serif", "sans");
  assert.ok(stack.includes("ui-sans-serif"), stack);
  assert.ok(stack.includes("system-ui"), stack);
  // 抽象族只保留栈尾这一个
  assert.equal((stack.match(/sans-serif/g) ?? []).length, 2, stack); // ui-sans-serif + 栈尾 sans-serif
  assert.ok(stack.endsWith(", sans-serif"), stack);
});

test("withCjkStack 幂等：再补一次链不产生重复", () => {
  const once = withCjkStack("Inter, sans-serif", "sans");
  const twice = withCjkStack(once, "sans");
  assert.equal(twice, once);
  assert.equal((once.match(/PingFang SC/g) ?? []).length, 1, once);
});

test("withCjkStack 对空值与纯空白原样返回", () => {
  assert.equal(withCjkStack("", "sans"), "");
  assert.equal(withCjkStack("   ", "sans"), "   ");
});

test("formatStack 只给含空白的家族加引号", () => {
  assert.equal(formatStack(["Inter", "Noto Sans SC", "serif"]), 'Inter, "Noto Sans SC", serif');
});

test("dedupeFamilies 大小写不敏感去重，默认不剥抽象族", () => {
  assert.deepEqual(dedupeFamilies(["Inter", "inter", "SERIF"]), ["Inter", "SERIF"]);
  assert.deepEqual(dedupeFamilies(["ui-serif", "serif", "Georgia"], { dropAbstract: true }), [
    "ui-serif",
    "Georgia",
  ]);
});
