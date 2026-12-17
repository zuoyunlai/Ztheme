import assert from "node:assert/strict";
import test from "node:test";

import {
  buildAliasMap,
  lifecycleOf,
  resolveSlug,
  validatePresetLifecycle,
} from "../utils/preset-lifecycle";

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

test("生命周期校验：主键存在、别名冲突、弃用替代链", () => {
  const slugs = new Set(["alpha", "beta", "old-alias"]);
  const issues = validatePresetLifecycle(
    {
      missing: {},
      alpha: { status: "deprecated" },
      beta: {
        status: "deprecated",
        aliases: ["Bad_Alias", "old-alias"],
        replacedBy: "alpha",
      },
      "old-alias": {},
    },
    slugs
  );
  assert.ok(issues.some((issue) => issue.includes("missing") && issue.includes("不存在")));
  assert.ok(issues.some((issue) => issue.includes("alpha") && issue.includes("replacedBy")));
  assert.ok(issues.some((issue) => issue.includes("Bad_Alias") && issue.includes("kebab-case")));
  assert.ok(issues.some((issue) => issue.includes("old-alias") && issue.includes("主键冲突")));
  assert.ok(issues.some((issue) => issue.includes("也是 deprecated")));

  assert.deepEqual(validatePresetLifecycle({}, slugs), []);
});
