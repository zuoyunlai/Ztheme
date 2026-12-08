import assert from "node:assert/strict";
import { test } from "node:test";
import { SENTRY_DATA_COLLECTION } from "../lib/sentry-options";

test("敏感数据默认不采集：用户身份、Cookie、请求体、AI 输入输出、数据库数据", () => {
  assert.equal(SENTRY_DATA_COLLECTION.userInfo, false);
  assert.equal(SENTRY_DATA_COLLECTION.cookies, false);
  assert.deepEqual(SENTRY_DATA_COLLECTION.httpBodies, []);
  assert.equal(SENTRY_DATA_COLLECTION.genAI.inputs, false);
  assert.equal(SENTRY_DATA_COLLECTION.genAI.outputs, false);
  assert.equal(SENTRY_DATA_COLLECTION.databaseQueryData, false);
});

test("请求头/响应头/URL 参数统一脱敏敏感头", () => {
  const deny = SENTRY_DATA_COLLECTION.httpHeaders.request.deny;
  assert.deepEqual(SENTRY_DATA_COLLECTION.httpHeaders.response.deny, deny);
  assert.deepEqual(SENTRY_DATA_COLLECTION.urlQueryParams.deny, deny);
  for (const pattern of ["forwarded", "-ip", "remote-", "via", "-user"]) {
    assert.ok(deny.includes(pattern), pattern);
  }
});
