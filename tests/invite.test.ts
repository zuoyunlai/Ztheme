import assert from "node:assert/strict";
import test from "node:test";

import { inviteCodesFromEnv, isInviteCodeValid, isInviteRequired } from "../lib/invite";

test("邀请码从逗号分隔 env 读取并去空白", () => {
  assert.deepEqual(
    inviteCodesFromEnv({ AUTH_SIGNUP_INVITE_CODES: " a ,, b , c " }),
    ["a", "b", "c"]
  );
  assert.equal(isInviteRequired({}), false);
  assert.equal(isInviteRequired({ AUTH_SIGNUP_INVITE_CODES: "a" }), true);
});

test("邀请码必须精确匹配，接受首尾空白", () => {
  const env = { AUTH_SIGNUP_INVITE_CODES: "alpha,beta" };
  assert.equal(isInviteCodeValid("alpha", env), true);
  assert.equal(isInviteCodeValid(" alpha ", env), true);
  assert.equal(isInviteCodeValid("gamma", env), false);
  assert.equal(isInviteCodeValid("", env), false);
  assert.equal(isInviteCodeValid(123, env), false);
  assert.equal(isInviteCodeValid("alpha", {}), false);
});
