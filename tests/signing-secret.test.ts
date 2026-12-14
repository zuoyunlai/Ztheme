import assert from "node:assert/strict";
import test from "node:test";

import { requireAuthSecret, requireSigningSecret, resolveAuthSecret, resolveSigningSecret } from "../lib/signing-secret";

/**
 * P2-5：签名密钥只有一种判定（AUTH_SECRET 优先、≥32 字符、非占位值）。
 *
 * 之前 env 体检只认 BETTER_AUTH_SECRET，令牌 HMAC 却认 AUTH_SECRET ?? BETTER_AUTH_SECRET
 * 且只判非空——「AUTH_SECRET=changeme」能签发可猜的私有主题链接而体检全绿。
 * 这里锁死两处共用的判定口径。
 */

const GOOD = "0123456789abcdef0123456789abcdef";

test("AUTH_SECRET 优先于 BETTER_AUTH_SECRET", () => {
  assert.equal(
    resolveSigningSecret({ AUTH_SECRET: GOOD, BETTER_AUTH_SECRET: "another-32-char-secret-value-here" }),
    GOOD
  );
});

test("未设 AUTH_SECRET 时回落到 BETTER_AUTH_SECRET", () => {
  assert.equal(resolveSigningSecret({ BETTER_AUTH_SECRET: GOOD }), GOOD);
});

test("显式空串的 AUTH_SECRET 不回落到 BETTER_AUTH_SECRET", () => {
  // ?? 只认 null/undefined：AUTH_SECRET="" 是明确误配，不能静默改用另一把密钥。
  assert.equal(resolveSigningSecret({ AUTH_SECRET: "", BETTER_AUTH_SECRET: GOOD }), null);
});

test("首尾空白会被裁掉，但裁后长度必须仍 ≥32", () => {
  assert.equal(resolveSigningSecret({ AUTH_SECRET: `  ${GOOD}  ` }), GOOD);
  assert.equal(resolveSigningSecret({ AUTH_SECRET: "   " }), null);
  assert.equal(resolveSigningSecret({ AUTH_SECRET: `  ${"a".repeat(31)}  ` }), null);
});

test("恰好 32 字符可用，31 字符不可用", () => {
  assert.equal(resolveSigningSecret({ AUTH_SECRET: "a".repeat(32) }), "a".repeat(32));
  assert.equal(resolveSigningSecret({ AUTH_SECRET: "a".repeat(31) }), null);
});

test("示例/占位密钥一律视为未设置（含裁剪后命中）", () => {
  for (const placeholder of ["YOUR_BETTER_AUTH_SECRET", "YOUR_AUTH_SECRET", "changeme", "change-me", "secret"]) {
    assert.equal(resolveSigningSecret({ AUTH_SECRET: placeholder }), null, placeholder);
    assert.equal(resolveSigningSecret({ AUTH_SECRET: `  ${placeholder}  ` }), null, placeholder);
  }
});

test("完全未配置返回 null", () => {
  assert.equal(resolveSigningSecret({}), null);
});

test("requireSigningSecret：可用时原样返回，不可用时抛出可操作错误", () => {
  assert.equal(requireSigningSecret({ AUTH_SECRET: GOOD }), GOOD);

  assert.throws(
    () => requireSigningSecret({ AUTH_SECRET: "short" }),
    (error: Error) =>
      error.message.includes("AUTH_SECRET") &&
      error.message.includes("32") &&
      error.message.includes("占位")
  );
});

test("resolveAuthSecret：BETTER_AUTH_SECRET 优先，缺失时回落 AUTH_SECRET", () => {
  assert.equal(
    resolveAuthSecret({ AUTH_SECRET: "a".repeat(40), BETTER_AUTH_SECRET: GOOD }),
    GOOD
  );
  assert.equal(resolveAuthSecret({ AUTH_SECRET: GOOD }), GOOD);
});

test("resolveAuthSecret：非空占位/短 BETTER 不回落到强 AUTH（体检必须报错）", () => {
  assert.equal(
    resolveAuthSecret({
      AUTH_SECRET: GOOD,
      BETTER_AUTH_SECRET: "YOUR_BETTER_AUTH_SECRET",
    }),
    null
  );
  assert.equal(resolveAuthSecret({ AUTH_SECRET: GOOD, BETTER_AUTH_SECRET: "" }), GOOD);
});

test("requireAuthSecret：不可用时抛出，且错误指向 BETTER_AUTH_SECRET", () => {
  assert.equal(requireAuthSecret({ BETTER_AUTH_SECRET: GOOD }), GOOD);
  assert.throws(
    () => requireAuthSecret({ BETTER_AUTH_SECRET: "changeme" }),
    (error: Error) =>
      error.message.includes("BETTER_AUTH_SECRET") && error.message.includes("32")
  );
});
