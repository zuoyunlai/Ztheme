import assert from "node:assert/strict";
import test from "node:test";

import { COLOR_TOKENS } from "../cli/audit.mjs";
import { COLOR_TOKEN_KEYS } from "../utils/token-kinds";

test("CLI 颜色令牌清单与站点真源保持一致", () => {
  assert.deepEqual(COLOR_TOKENS, [...COLOR_TOKEN_KEYS]);
});
