import assert from "node:assert/strict";
import test from "node:test";

import { POST } from "../app/r/check/route";

function check(body: unknown, ip?: string) {
  return POST(
    new Request("http://localhost/r/check", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(ip ? { "x-forwarded-for": ip } : {}),
      },
      body: JSON.stringify(body),
    })
  );
}

test("/r/check 拒绝超大请求体与超量结构", async () => {
  const huge = await check({ light: { primary: "x".repeat(300_000) }, dark: {} });
  assert.equal(huge.status, 413);

  const manyBrands = Object.fromEntries(
    Array.from({ length: 21 }, (_, index) => [
      `brand-${index}`,
      { light: { primary: "#111111" }, dark: {} },
    ])
  );
  assert.equal((await check({ light: {}, dark: {}, brands: manyBrands })).status, 400);

  const manyAssertions = Array.from({ length: 201 }, () => ({
    kind: "tracking",
    expect: "normal",
  }));
  assert.equal(
    (await check({ light: { primary: "#111111" }, assertions: manyAssertions })).status,
    400
  );
});

test("/r/check brands 只有实际 light/dark 键才算有效输入", async () => {
  const empty = await check({
    light: {},
    dark: {},
    brands: { empty: { light: {}, dark: {} }, missing: {} },
  });
  assert.equal(empty.status, 400);
  assert.equal((await empty.json()).error, "empty");

  const valid = await check({
    brands: { acme: { light: {}, dark: { primary: "#111111" } } },
  });
  assert.equal(valid.status, 200);
});

test("/r/check 未知断言 kind 不再按默认分支判定", async () => {
  const res = await check({
    light: { primary: "#111111" },
    assertions: [{ kind: "not-a-rule", expect: "normal" }],
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, "invalid_assertions");
});

test("/r/check 按 IP 限流（部署方声明了可信反代层数时）", async () => {
  // R-05：IP 维度限流只在「部署方声明了 TRUSTED_PROXY_HOPS」时才生效——
  // 直连部署下客户端能伪造代理头，取不到可信 IP 就无法按来源分桶。
  // 这里显式声明一层反代，模拟生产的有反代形态。
  const previousHops = process.env.TRUSTED_PROXY_HOPS;
  process.env.TRUSTED_PROXY_HOPS = "1";
  try {
    const ip = "203.0.113.77";
    let lastStatus = 0;
    for (let i = 0; i < 301; i += 1) {
      const res = await check({ light: { primary: "#111111" }, dark: {} }, ip);
      lastStatus = res.status;
    }
    assert.equal(lastStatus, 429);
  } finally {
    if (previousHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = previousHops;
  }
});

test("/r/check 返回项目侧 CJK 判定：只判声明了的令牌", async () => {
  const res = await check({ light: { "font-sans": "Inter, sans-serif" }, dark: {} });
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    cjk: { declared: boolean; ok: boolean; checks: { name: string; detail: string }[] };
  };
  assert.equal(json.cjk.declared, true);
  assert.equal(json.cjk.ok, false);
  assert.equal(json.cjk.checks.length, 1);
  assert.equal(json.cjk.checks[0]!.name, "cjk-sans");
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
