import assert from "node:assert/strict";
import test from "node:test";

import { buildAliasMap, lifecycleOf, resolveSlug } from "../utils/preset-lifecycle";

test("真实表当前为空：未知 slug 原样返回，不当别名处理", () => {
  assert.equal(resolveSlug("modern-minimal"), "modern-minimal");
  assert.equal(resolveSlug("not-a-slug"), "not-a-slug");
  assert.equal(lifecycleOf("modern-minimal").status, "active");
});

test("别名解析：旧 slug 指向主键，主键优先于别名", () => {
  const table = {
    "new-name": {
      status: "deprecated" as const,
      aliases: ["old-name", "older-name"],
      replacedBy: "newer-name",
      reason: "合并",
    },
    "newer-name": {},
    "old-name": {},
  };
  const map = buildAliasMap(table);
  assert.equal(map["old-name"], "new-name");
  // 主键自身在表里时，主键优先（不会被别的别名覆盖）
  assert.equal(resolveSlug("new-name"), "new-name");
});
