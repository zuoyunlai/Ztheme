import assert from "node:assert/strict";
import test from "node:test";

import ledger from "../data/preset-licenses.json";
import { buildThemeIndex } from "../utils/theme-index";
import { ALLOWED_LICENSES } from "../utils/license-id";
import { PRESET_NAMES } from "../utils/preset-names";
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
    // 机器可读面已中文化：有中文主名时 label 必须是中文名，而不是英文原名
    const zh = PRESET_NAMES[item.slug]?.zh;
    if (zh) assert.equal(item.label, zh, item.slug);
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

test("索引带出许可，且与内置台账同源；台账漏登记时兜底 unknown", () => {
  const index = buildThemeIndex("https://ztheme.example.com");
  const items = (ledger as { items: Record<string, { license?: string }> }).items;

  for (const item of index.items) {
    assert.equal(typeof item.license, "string", item.slug);
    assert.ok(ALLOWED_LICENSES.includes(item.license), item.slug + " 的许可不在白名单：" + item.license);
    assert.equal(item.license, items[item.slug]?.license ?? "unknown", item.slug);
  }

  // 注入一套台账里没有的预设：必须兜底成 unknown，而不是缺字段或空串
  const injected = buildThemeIndex("https://ztheme.example.com", {
    "not-in-ledger": { label: "未登记", styles: defaultPresets["modern-minimal"]!.styles },
  } as never);
  assert.equal(injected.items[0]!.license, "unknown");
});

test("索引带 verified 三态标记，结论与 verifyTheme 同源", () => {
  const index = buildThemeIndex("https://ztheme.example.com");
  for (const item of index.items) {
    // V2 起是三态（verified / failing / unverified），不再是布尔
    assert.ok(
      ["verified", "failing", "unverified"].includes(item.verified),
      item.slug + " → " + String(item.verified)
    );
    const preset = defaultPresets[item.slug];
    assert.ok(preset, item.slug);
    const report = verifyTheme(item.slug, preset.label ?? item.slug, preset.styles as never);
    const failures =
      report.contrast.fails.length +
      report.rules.failed.length +
      (report.cjk.ok ? 0 : 1);
    const expected = report.ok
      ? "verified"
      : failures > 0
        ? "failing"
        : report.contrast.unknown.length > 0
          ? "unverified"
          : "failing";
    assert.equal(item.verified, expected, item.slug);
  }
});
