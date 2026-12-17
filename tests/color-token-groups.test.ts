import assert from "node:assert/strict";
import test from "node:test";

import { COLOR_PREVIEW_GROUPS, COLOR_TOKEN_GROUPS } from "../utils/color-token-meta";
import { COLOR_TOKEN_KEYS } from "../utils/token-kinds";

test("编辑器颜色分组覆盖全部规范颜色令牌且无重复", () => {
  const keys = COLOR_TOKEN_GROUPS.flatMap((group) => group.colors.map((color) => color.key));
  assert.equal(new Set(keys).size, keys.length, "颜色分组里存在重复令牌");
  assert.deepEqual([...keys].sort(), [...COLOR_TOKEN_KEYS].sort());
  for (const group of COLOR_TOKEN_GROUPS) {
    assert.ok(group.title.trim().length > 0);
    for (const color of group.colors) {
      assert.ok(color.label.trim().length > 0, `${color.key} 缺少展示标签`);
    }
  }
});

test("颜色预览分组覆盖全部规范颜色令牌且无重复", () => {
  const keys = COLOR_PREVIEW_GROUPS.flatMap((group) => group.colors.map((color) => color.key));
  assert.equal(new Set(keys).size, keys.length, "颜色预览分组里存在重复令牌");
  assert.deepEqual([...keys].sort(), [...COLOR_TOKEN_KEYS].sort());
  for (const group of COLOR_PREVIEW_GROUPS) {
    assert.ok(group.title.trim().length > 0);
    for (const color of group.colors) {
      assert.ok(color.label.trim().length > 0, `${color.key} 缺少展示标签`);
    }
  }
});
