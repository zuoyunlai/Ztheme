import assert from "node:assert/strict";
import test from "node:test";

import { buildThemeIndex } from "../utils/theme-index";
import { defaultPresets } from "../utils/theme-presets";
import { verifyTheme } from "../utils/theme-verified";

test("/r/themes/index.json 的体积 < 8KB（给 agent 的入口不能烧上下文）", () => {
  const index = buildThemeIndex("https://ztheme.example.com");
  const bytes = Buffer.byteLength(JSON.stringify(index));
  assert.ok(bytes < 8 * 1024, "实测 " + bytes + " 字节，超过 8KB");
  // registry.json 是 294KB 级别；这里必须是数量级更小，否则换成它没有意义
  assert.ok(bytes < 294_299 / 20, "实测 " + bytes + " 字节");
});

test("索引覆盖全部预设，且每项都有挑主题需要的字段", () => {
  const index = buildThemeIndex("https://ztheme.example.com");
  assert.equal(index.count, Object.keys(defaultPresets).length);
  assert.equal(index.items.length, index.count);

  for (const item of index.items) {
    assert.ok(item.slug.length > 0, "缺 slug");
    assert.ok(item.label.length > 0, "缺 label: " + item.slug);
    assert.ok(item.intent.length > 0, "缺 intent: " + item.slug);
    assert.ok(item.intent.length <= 30, "intent 过长: " + item.slug);
    assert.match(item.primary, /^#|oklch|rgb|hsl/i, "primary 不像颜色: " + item.slug);
    // rulesUrl 与 slug 可推导（{base}/r/themes/{slug}/rules），不再重复占用体积
    assert.equal("rulesUrl" in item, false, "rulesUrl 应已移除: " + item.slug);
  }
});

test("索引条目按 slug 稳定排序，且不含 cssVars", () => {
  const index = buildThemeIndex("https://ztheme.example.com");
  const slugs = index.items.map((i) => i.slug);
  assert.deepEqual(slugs, [...slugs].sort());
  assert.equal(JSON.stringify(index).includes("cssVars"), false);
});

test("索引带 verified 标记，结论与 verifyTheme 一致", () => {
  const index = buildThemeIndex("https://ztheme.example.com");
  for (const item of index.items) {
    assert.equal(typeof item.verified, "boolean", item.slug);
    const preset = defaultPresets[item.slug];
    const expected = verifyTheme(item.slug, preset.label ?? item.slug, preset.styles as never).ok;
    assert.equal(item.verified, expected, item.slug);
  }
});
