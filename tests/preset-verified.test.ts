import assert from "node:assert/strict";
import test from "node:test";

import { isVerifiedPreset } from "../utils/preset-verified";
import { defaultPresets } from "../utils/theme-presets";

test("42 套预设都能在客户端查到 verified", () => {
  const bad = Object.keys(defaultPresets).filter((slug) => !isVerifiedPreset(slug));
  assert.deepEqual(bad, []);
});

test("未知 slug（例如用户保存的主题 id）不算 verified", () => {
  assert.equal(isVerifiedPreset("3f1c2a9e-not-a-preset"), false);
});
