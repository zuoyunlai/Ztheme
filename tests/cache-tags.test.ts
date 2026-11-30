import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { CACHE_TAGS } from "../utils/cache-tags";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SERVER_FILES = [
  "actions/community-themes.ts",
  "actions/themes.ts",
  "app/r/themes/[id]/badge/route.ts",
];

test("按主题的公开缓存读写共用同一组 tag 常量", () => {
  for (const file of SERVER_FILES) {
    const source = readFileSync(join(ROOT, file), "utf8");
    assert.equal(source.includes('"community-themes"'), false, `${file} 仍写死 community-themes`);
    assert.equal(
      source.includes('"community-tag-counts"'),
      false,
      `${file} 仍写死 community-tag-counts`
    );
  }
  assert.equal(CACHE_TAGS.communityThemes, "community-themes");
  assert.equal(CACHE_TAGS.communityTagCounts, "community-tag-counts");
});
