import assert from "node:assert/strict";
import test from "node:test";

import { describePostgresUrl, isPostgresUrl } from "../db/postgres";

test("postgres URL 识别：postgres:// 与 postgresql:// 都算", () => {
  assert.equal(isPostgresUrl("postgres://u:p@localhost:5432/db"), true);
  assert.equal(isPostgresUrl("postgresql://u:p@localhost:5432/db"), true);
  assert.equal(isPostgresUrl("pglite:./.pglite"), false);
  assert.equal(isPostgresUrl(undefined), false);
  assert.equal(isPostgresUrl(""), false);
});

test("启动日志脱敏：只留 host/port/db，不带密码", () => {
  const shown = describePostgresUrl(
    "postgres://alice:sup3rsecret@db.example.com:6543/ztheme?sslmode=require"
  );
  assert.equal(shown, "db.example.com:6543/ztheme");
  assert.equal(shown.includes("sup3rsecret"), false);
});

test("缺省端口按 5432 显示", () => {
  assert.equal(describePostgresUrl("postgres://user@localhost/ztheme"), "localhost:5432/ztheme");
});
