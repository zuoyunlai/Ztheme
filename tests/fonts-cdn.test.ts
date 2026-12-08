import assert from "node:assert/strict";
import test from "node:test";

import {
  FONT_CSS_ORIGIN,
  LOCAL_FAMILY_LIST,
  buildFontCssUrl,
  isLocallyHosted,
} from "../lib/fonts-cdn";

/**
 * 字体 CSS 的唯一真源：默认走境内镜像，家族名必须编码，自托管家族判定
 * 大小写不敏感。此前 URL 构造在 utils 与 theme-script 各写一份、硬编码官方域，
 * 这里锁住收敛后的口径。
 */

test("默认主机是境内镜像（未配置 NEXT_PUBLIC_FONT_CSS_ORIGIN 时）", () => {
  assert.equal(FONT_CSS_ORIGIN, "https://fonts.googleapis.cn");
});

test("buildFontCssUrl：家族名编码、权重用分号连接、display=swap", () => {
  assert.equal(
    buildFontCssUrl("Noto Sans SC", ["400", "700"]),
    `${FONT_CSS_ORIGIN}/css2?family=Noto%20Sans%20SC:wght@400;700&display=swap`
  );
});

test("buildFontCssUrl：默认权重 400，特殊字符不拼进 URL 原样", () => {
  assert.equal(
    buildFontCssUrl("Fira Code"),
    `${FONT_CSS_ORIGIN}/css2?family=Fira%20Code:wght@400&display=swap`
  );
  const url = buildFontCssUrl("A & B", ["400"]);
  assert.ok(!url.includes("A & B"));
  assert.ok(url.includes("A%20%26%20B"));
});

test("isLocallyHosted：清单内家族命中，大小写与首尾空白不敏感", () => {
  assert.ok(LOCAL_FAMILY_LIST.length > 0, "自托管清单不应为空（批次 P 已补齐两个家族）");
  const family = LOCAL_FAMILY_LIST[0]!;
  assert.equal(isLocallyHosted(family), true);
  assert.equal(isLocallyHosted(`  ${family.toUpperCase()}  `), true);
  assert.equal(isLocallyHosted("Definitely Not A Font Family"), false);
});

test("LOCAL_FAMILY_LIST 不可变，防止消费方原地改清单", () => {
  assert.equal(Object.isFrozen(LOCAL_FAMILY_LIST), true);
});
