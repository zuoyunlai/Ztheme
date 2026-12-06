import assert from "node:assert/strict";
import test from "node:test";

import { GET } from "../app/r/themes/[id]/verified/route";

function call(id: string) {
  return GET(new Request(`http://localhost/r/themes/${encodeURIComponent(id)}/verified`), {
    params: Promise.resolve({ id }),
  });
}

test("verified 端点：合法内置预设返回已发布结论", async () => {
  const res = await call("modern-minimal");
  assert.equal(res.status, 200);
  const body = (await res.json()) as { slug?: string; schema?: string };
  assert.equal(body.slug, "modern-minimal");
  assert.equal(body.schema, "ztheme.verified/1");
});

test("verified 端点：.json 后缀与别名仍可读", async () => {
  const withSuffix = await call("modern-minimal.json");
  assert.equal(withSuffix.status, 200);
  assert.equal((await withSuffix.json()).slug, "modern-minimal");
});

test("verified 端点：拒绝路径穿越，不得读取仓库任意 JSON", async () => {
  const attacks = [
    "../../../package",
    "..%2F..%2F..%2Fpackage",
    "..%5C..%5C..%5Cpackage",
    "../public/r/verified/modern-minimal",
    "/etc/passwd",
    "..",
    ".",
  ];

  for (const attack of attacks) {
    const res = await call(attack);
    assert.equal(res.status, 404, `${attack} 必须 404，实际 ${res.status}`);
    const text = await res.text();
    assert.doesNotMatch(text, /"name":\s*"ztheme"/, `${attack} 泄露了 package.json`);
  }
});

test("verified 端点：非 kebab-case slug 一律 404", async () => {
  for (const id of ["Modern_Minimal", "modern minimal", "a/b", "", "x".repeat(200)]) {
    const res = await call(id);
    assert.equal(res.status, 404, `${JSON.stringify(id)} 必须 404`);
  }
});
