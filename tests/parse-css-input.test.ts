import assert from "node:assert/strict";
import test from "node:test";

import { parseCssInput } from "../utils/parse-css-input";

/**
 * 「从 CSS 导入主题」的解析口径：
 * - 只认 :root（亮）与 .dark（暗）两个块里的变量；
 * - 只收默认主题里存在的令牌名，未知变量丢弃；
 * - 颜色统一转 hex（裸 HSL 三元组自动补 hsl()），非颜色令牌原样保留。
 */

test(":root 里的颜色转 hex、非颜色令牌原样保留", () => {
  const { lightColors, darkColors } = parseCssInput(
    ":root { --primary: 220 90% 56%; --background: #102030; --radius: 0.5rem; }"
  );

  assert.equal(lightColors.primary, "#2a6df4");
  assert.equal(lightColors.background, "#102030");
  assert.equal(lightColors.radius, "0.5rem");
  assert.deepEqual(darkColors, {});
});

test(".dark 块单独解析，与 :root 互不污染", () => {
  const { lightColors, darkColors } = parseCssInput(
    ".dark { --primary: 220 90% 40%; }"
  );

  assert.deepEqual(lightColors, {});
  assert.equal(darkColors.primary, "#0a47c2");
});

test("同一个块里两个模式都出现时各归各位", () => {
  const { lightColors, darkColors } = parseCssInput(`
    :root { --background: #ffffff; }
    .dark { --background: #000000; }
  `);
  assert.equal(lightColors.background, "#ffffff");
  assert.equal(darkColors.background, "#000000");
});

test("未知变量名被丢弃，不会写入主题", () => {
  const { lightColors } = parseCssInput(
    ":root { --not-a-token: red; --primary: #123456; }"
  );
  assert.deepEqual(Object.keys(lightColors), ["primary"]);
});

test("同一令牌重复声明：后出现的生效", () => {
  const { lightColors } = parseCssInput(
    ":root { --primary: 220 90% 56%; --primary: #ff0000; }"
  );
  assert.equal(lightColors.primary, "#ff0000");
});

test("无 CSS 块或纯文本输入返回两个空对象", () => {
  for (const input of ["", "no css here", "body { color: red; }"]) {
    const result = parseCssInput(input);
    assert.deepEqual(result.lightColors, {}, input);
    assert.deepEqual(result.darkColors, {}, input);
  }
});

test("声明里的多余空白不影响解析", () => {
  const { lightColors } = parseCssInput(":root{   --primary  :   #abcdef ; --radius:1rem; }");
  assert.equal(lightColors.primary, "#abcdef");
  assert.equal(lightColors.radius, "1rem");
});
