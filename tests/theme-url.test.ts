import assert from "node:assert/strict";
import test from "node:test";

import { usablePresetSlug } from "../utils/theme-url";

const slugs = new Set(["modern-minimal", "vintage-paper"]);

test("只有公开索引里的预设才拼进地址", () => {
  assert.equal(usablePresetSlug("modern-minimal", slugs), "modern-minimal");
  assert.equal(usablePresetSlug("vintage-paper", slugs), "vintage-paper");
});

test("default 与未发布草稿一律退化为 null（实测它们全是 404）", () => {
  assert.equal(usablePresetSlug("default", slugs), null);
  assert.equal(usablePresetSlug("my-draft", slugs), null);
  assert.equal(usablePresetSlug(undefined, slugs), null);
  assert.equal(usablePresetSlug(null, slugs), null);
});

test("索引还没加载完时也退化，避免先闪一个 404 地址再改", () => {
  assert.equal(usablePresetSlug("modern-minimal", null), null);
});
