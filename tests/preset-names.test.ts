import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PRESET_NAMES,
  matchesPresetSearch,
  presetDisplayName,
  presetNameZh,
} from "../utils/preset-names";
import { defaultPresets } from "../utils/theme-presets";

test("42 套内置预设都有中文主名", () => {
  for (const id of Object.keys(defaultPresets)) {
    assert.ok(presetNameZh(id), id);
  }
});

test("presetNameZh：空 id 与未知 id 返回 undefined", () => {
  assert.equal(presetNameZh(null), undefined);
  assert.equal(presetNameZh(undefined), undefined);
  assert.equal(presetNameZh(""), undefined);
  assert.equal(presetNameZh("no-such-preset"), undefined);
  assert.equal(presetNameZh("modern-minimal"), "留白");
});

test("presetDisplayName：中文主名 > 英文 label > slug", () => {
  assert.equal(presetDisplayName("modern-minimal", "Modern Minimal"), "留白");
  assert.equal(presetDisplayName("unknown-slug", "English Label"), "English Label");
  assert.equal(presetDisplayName("unknown-slug"), "unknown-slug");
});

test("matchesPresetSearch：空查询命中，主名/别名/英文/slug 均可搜到", () => {
  assert.equal(matchesPresetSearch("modern-minimal", "   "), true);
  assert.equal(matchesPresetSearch("modern-minimal", "极简"), true);
  assert.equal(matchesPresetSearch("modern-minimal", "留白"), true);
  assert.equal(matchesPresetSearch("modern-minimal", "Modern"), true);
  assert.equal(matchesPresetSearch("modern-minimal", "MODERN-MINIMAL"), true);
  assert.equal(matchesPresetSearch("modern-minimal", "不存在的词"), false);
});

test("别名表非空且不含空串", () => {
  for (const [id, entry] of Object.entries(PRESET_NAMES)) {
    assert.ok(entry.zh, id);
    for (const alias of entry.aliases ?? []) {
      assert.ok(alias.trim().length > 0, id);
    }
  }
});
