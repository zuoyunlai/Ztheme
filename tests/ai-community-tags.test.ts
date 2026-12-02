import assert from "node:assert/strict";
import test from "node:test";

import {
  buildCommunityTagInput,
  sanitizeSuggestedTags,
} from "../utils/ai/community-tags";
import { defaultThemeState } from "../config/theme";

test("标签建议输入只带少量关键 token", () => {
  const styles = structuredClone(defaultThemeState.styles);
  styles.light.primary = "#3b82f6";
  styles.dark.primary = "#60a5fa";
  styles.light["font-sans"] = "Inter, sans-serif";

  const input = buildCommunityTagInput("海盐蓝", styles);
  assert.equal(input.name, "海盐蓝");
  assert.equal(input.light.primary, "#3b82f6");
  assert.equal(input.dark.primary, "#60a5fa");
  assert.ok(Object.keys(input.light).length <= 12);
  assert.ok(!("chart-1" in input.light));
  assert.ok(input.allowedTags.includes("minimal"));
});

test("只保留合法、去重且最多 3 个标签", () => {
  const tags = sanitizeSuggestedTags([
    "minimal",
    "minimal",
    " cool ",
    "not-a-tag",
    "professional",
    "retro",
  ]);
  assert.deepEqual(tags, ["minimal", "cool", "professional"]);
});
