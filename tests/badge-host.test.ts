import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import test from "node:test";

// 徽章路由的 unstable_cache 依赖 Next 请求作用域；单测里换成直通实现，
// Host 信任逻辑仍走真实路由代码。
const moduleWithHooks = nodeModule as typeof nodeModule & {
  registerHooks(hooks: {
    resolve: (
      specifier: string,
      context: unknown,
      nextResolve: (specifier: string, context: unknown) => unknown
    ) => unknown;
    load: (
      url: string,
      context: unknown,
      nextLoad: (url: string, context: unknown) => unknown
    ) => unknown;
  }): { deregister(): void };
};

/**
 * §5.3 可证伪检查 #6：伪造 Host 请求公开端点，响应里的链接必须指向
 * 配置的对外域名（SITE_URL），不能跟随请求 Host。
 *
 * badge 是给别人贴出去的永久链接，目标域名一旦跟 Host 走，
 * 攻击者就能让我们的徽章指向自己的站点。
 */
test("badge 用 SITE_URL 拼链接，忽略伪造的 Host", async (t) => {
  const hooks = moduleWithHooks.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "next/cache") {
        return { url: "test:next-cache", shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === "test:next-cache") {
        return {
          format: "module",
          source:
            "export function revalidateTag() {} export function unstable_cache(fn) { return fn; }",
          shortCircuit: true,
        };
      }
      return nextLoad(url, context);
    },
  });
  t.after(() => hooks.deregister());

  const { GET } = await import("../app/r/themes/[id]/badge/route");

  const response = await GET(
    new Request("http://evil.example/r/themes/soft-pop/badge.svg"),
    { params: Promise.resolve({ id: "soft-pop.svg" }) }
  );
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.ok(!body.includes("evil.example"), "不得把请求 Host 写进徽章链接");
  assert.ok(
    body.includes("http://localhost:3001/r/themes/soft-pop/verified"),
    `徽章应链到 SITE_URL 派生地址：${body.slice(0, 200)}`
  );
});
