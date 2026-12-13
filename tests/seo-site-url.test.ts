import assert from "node:assert/strict";
import { test } from "node:test";

import { siteUrlError } from "../lib/site";

test("生产环境拒绝本机站点地址", () => {
  for (const url of ["http://localhost:3001", "https://127.0.0.1", "http://[::1]:3000"]) {
    assert.ok(siteUrlError(url, "production"), url);
  }
});

test("生产环境接受公网站点地址", () => {
  assert.equal(siteUrlError("https://ztheme.example.com", "production"), null);
});

test("开发环境允许本机地址", () => {
  assert.equal(siteUrlError("http://localhost:3001", "development"), null);
});

test("生产环境拒绝非法 URL", () => {
  assert.ok(siteUrlError("not a url", "production"));
});

test("显式允许时生产环境放行本机地址", () => {
  assert.equal(siteUrlError("http://localhost:3001", "production", true), null);
});
