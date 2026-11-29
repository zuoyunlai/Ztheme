import assert from "node:assert/strict";
import test from "node:test";

import { createHandlerRegistry } from "../utils/post-login-handlers";

test("同一动作可以注册多个 handler，移除只影响自己", () => {
  const registry = createHandlerRegistry<"LIKE_THEME" | "SAVE_THEME">();
  const first = () => {};
  const second = () => {};

  registry.add("LIKE_THEME", first);
  registry.add("LIKE_THEME", second);
  registry.add("SAVE_THEME", first);

  assert.equal(registry.get("LIKE_THEME").length, 2);
  assert.equal(registry.has("LIKE_THEME"), true);

  registry.remove("LIKE_THEME", first);
  assert.deepEqual(registry.get("LIKE_THEME"), [second]);
  assert.equal(registry.has("SAVE_THEME"), true);

  registry.remove("LIKE_THEME", second);
  assert.equal(registry.has("LIKE_THEME"), false);
  assert.equal(registry.has("SAVE_THEME"), true);
});
