import assert from "node:assert/strict";
import test from "node:test";

import { POST } from "../app/r/check/route";

function check(body: unknown) {
  return POST(
    new Request("http://localhost/r/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

test("/r/check 返回项目侧 CJK 判定：只判声明了的令牌", async () => {
  const res = await check({ light: { "font-sans": "Inter, sans-serif" }, dark: {} });
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    cjk: { declared: boolean; ok: boolean; checks: { name: string; detail: string }[] };
  };
  assert.equal(json.cjk.declared, true);
  assert.equal(json.cjk.ok, false);
  assert.equal(json.cjk.checks.length, 1);
  assert.equal(json.cjk.checks[0].name, "cjk-sans");
});

test("/r/check 没有字体令牌时 declared=false，不制造失败", async () => {
  const res = await check({ light: { primary: "#111111", background: "#ffffff" }, dark: {} });
  const json = (await res.json()) as { cjk: { declared: boolean; ok: boolean } };
  assert.equal(json.cjk.declared, false);
  assert.equal(json.cjk.ok, true);
});

test("/r/check 带同类中文回退时 cjk 通过", async () => {
  const res = await check({
    light: { "font-sans": 'Inter, "PingFang SC", sans-serif' },
    dark: {},
  });
  const json = (await res.json()) as { cjk: { declared: boolean; ok: boolean } };
  assert.equal(json.cjk.declared, true);
  assert.equal(json.cjk.ok, true);
});
