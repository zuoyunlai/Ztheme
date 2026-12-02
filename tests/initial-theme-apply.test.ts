import assert from "node:assert/strict";
import test from "node:test";

import { shouldApplyInitialTheme, toMillis } from "../utils/initial-theme-apply";

const base = {
  appliedThemeId: "t1",
  appliedUpdatedAt: 1000,
  incomingThemeId: "t1",
  incomingUpdatedAt: 1000,
  hasUnsavedChanges: false,
};

test("换主题一定灌入", () => {
  assert.equal(shouldApplyInitialTheme({ ...base, incomingThemeId: "t2" }), true);
});

test("同一主题、updatedAt 没变 → 不灌（避免每次重渲染冲掉编辑）", () => {
  assert.equal(shouldApplyInitialTheme(base), false);
});

test("服务端 updatedAt 变新且本地无未保存改动 → 灌入（修掉陈旧颜色）", () => {
  assert.equal(shouldApplyInitialTheme({ ...base, incomingUpdatedAt: 2000 }), true);
});

test("服务端 updatedAt 变新但本地有未保存改动 → 先不灌，保住用户的编辑", () => {
  assert.equal(
    shouldApplyInitialTheme({ ...base, incomingUpdatedAt: 2000, hasUnsavedChanges: true }),
    false
  );
});

test("任一侧缺 updatedAt → 保守不灌", () => {
  assert.equal(shouldApplyInitialTheme({ ...base, appliedUpdatedAt: null }), false);
  assert.equal(shouldApplyInitialTheme({ ...base, incomingUpdatedAt: null }), false);
});

test("Date / ISO 字符串 / 毫秒都能归一", () => {
  assert.equal(toMillis(new Date(1000)), 1000);
  assert.equal(toMillis("1970-01-01T00:00:01.000Z"), 1000);
  assert.equal(toMillis(1000), 1000);
  assert.equal(toMillis(undefined), null);
  assert.equal(toMillis("not a date"), null);
  assert.equal(toMillis(Number.NaN), null);
});
