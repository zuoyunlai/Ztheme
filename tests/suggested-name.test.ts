import assert from "node:assert/strict";
import test from "node:test";

import { sanitizeSuggestedName, SUGGESTED_NAME_MAX } from "../utils/ai/suggested-name";

test("正常名字原样返回，去掉包裹的引号与书名号", () => {
  assert.equal(sanitizeSuggestedName("温暖咖啡馆"), "温暖咖啡馆");
  assert.equal(sanitizeSuggestedName("「温暖咖啡馆」"), "温暖咖啡馆");
  assert.equal(sanitizeSuggestedName('"Warm Coffee"'), "Warm Coffee");
  assert.equal(sanitizeSuggestedName("  Warm   Coffee  "), "Warm Coffee");
});

test("不是名字的东西一律丢弃，不编", () => {
  assert.equal(sanitizeSuggestedName(undefined), undefined);
  assert.equal(sanitizeSuggestedName(null), undefined);
  assert.equal(sanitizeSuggestedName(42), undefined);
  assert.equal(sanitizeSuggestedName(""), undefined);
  assert.equal(sanitizeSuggestedName("   "), undefined);
  assert.equal(sanitizeSuggestedName("暖"), undefined);
  assert.equal(sanitizeSuggestedName("这是一个很温暖很好看的咖啡馆主题风格"), undefined);
  assert.equal(sanitizeSuggestedName("温暖，咖啡馆"), undefined);
});

test("长度上限是硬的（超长不截断，直接丢弃）", () => {
  assert.equal(
    sanitizeSuggestedName("a".repeat(SUGGESTED_NAME_MAX)),
    "a".repeat(SUGGESTED_NAME_MAX)
  );
  assert.equal(sanitizeSuggestedName("a".repeat(SUGGESTED_NAME_MAX + 1)), undefined);
});
