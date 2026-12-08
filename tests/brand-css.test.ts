import assert from "node:assert/strict";
import { test } from "node:test";

import { brandCssBlocks } from "../utils/brand-css";

const brand = (id: string) => ({
  id,
  light: "--background: #fff;\n--foreground: #111;",
  dark: "--background: #000;\n--foreground: #eee;",
});

test("没有品牌时返回空串，调用方可直接拼接", () => {
  assert.equal(brandCssBlocks([]), "");
});

test("单个品牌生成亮暗两个选择器，深色叠在 .dark 上", () => {
  const css = brandCssBlocks([brand("acme")]);

  assert.match(css, /\/\* brand: acme/);
  assert.match(css, /\[data-brand="acme"\] \{/);
  assert.match(css, /\[data-brand="acme"\]\.dark \{/);
  assert.match(css, /  --background: #fff;/);
  assert.match(css, /  --background: #000;/);

  // 亮色块必须排在深色块之前
  assert.ok(css.indexOf('[data-brand="acme"] {') < css.indexOf('[data-brand="acme"].dark {'));
});

test("非法品牌 id 被过滤，只保留小写 slug", () => {
  const css = brandCssBlocks([brand("Acme"), brand("a b"), brand("../x"), brand("ok-brand")]);

  assert.match(css, /\[data-brand="ok-brand"\]/);
  assert.doesNotMatch(css, /data-brand="Acme"/);
  assert.doesNotMatch(css, /a b/);
  assert.doesNotMatch(css, /\.\.\//);
});

test("多品牌按输入顺序拼接，声明行统一缩进", () => {
  const css = brandCssBlocks([brand("one"), brand("two")]);

  assert.ok(css.indexOf('[data-brand="one"]') < css.indexOf('[data-brand="two"]'));
  // 原始行的前导空白会先 trim 再补两个空格，不会累积缩进
  const padded = brandCssBlocks([{ id: "p", light: "    --x: 1;", dark: "--y: 2;" }]);
  assert.match(padded, /\n  --x: 1;\n/);
  assert.doesNotMatch(padded, /\n {3,}--x/);
});
