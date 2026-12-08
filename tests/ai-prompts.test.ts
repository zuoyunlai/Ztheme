import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BRAND_DERIVE_SYSTEM,
  COMMUNITY_TAGS_SYSTEM,
  ENHANCE_PROMPT_SYSTEM,
  FINDINGS_EXPLAIN_SYSTEM,
  GENERATE_THEME_SYSTEM,
  THEME_EXTRACT_SYSTEM,
  AUDIT_EXPLAIN_SYSTEM,
} from "../lib/ai/prompts";

const PROMPTS = {
  GENERATE_THEME_SYSTEM,
  ENHANCE_PROMPT_SYSTEM,
  AUDIT_EXPLAIN_SYSTEM,
  FINDINGS_EXPLAIN_SYSTEM,
  THEME_EXTRACT_SYSTEM,
  COMMUNITY_TAGS_SYSTEM,
  BRAND_DERIVE_SYSTEM,
};

test("七份系统提示都是非空且以角色头开始", () => {
  for (const [name, prompt] of Object.entries(PROMPTS)) {
    assert.ok(prompt.length > 100, `${name} 内容过短`);
    assert.ok(prompt.startsWith("# Role"), `${name} 缺少角色头`);
  }
});

test("生成主题提示保留配对令牌与阴影令牌的关键约束", () => {
  assert.match(GENERATE_THEME_SYSTEM, /Paired color tokens/);
  assert.match(GENERATE_THEME_SYSTEM, /Shadow tokens/);
  assert.match(GENERATE_THEME_SYSTEM, /chart-1 through chart-5/);
});
