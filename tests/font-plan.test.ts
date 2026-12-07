import assert from "node:assert/strict";
import test from "node:test";

import { CANONICAL_WEIGHTS, buildPlanTable, planFont } from "../utils/fonts/plan";

test("自托管家族走本地通道，且不再产生 CDN 请求", () => {
  const plan = planFont("Inter");
  assert.equal(plan?.kind, "local");
});

test("系统字体被判成 system：Georgia、Courier New 这类 Google 上根本没有", () => {
  assert.equal(planFont("Georgia")?.kind, "system");
  assert.equal(planFont("Courier New")?.kind, "system");
  assert.equal(planFont("Menlo")?.kind, "system");
});

test("generic 关键字与系统 CJK 家族都不需要投递", () => {
  assert.equal(planFont("serif")?.kind, "system");
  assert.equal(planFont("system-ui")?.kind, "system");
  assert.equal(planFont("PingFang SC")?.kind, "system");
});

test("CJK 特例走自己的 CSS 地址（霞鹜文楷 = npmmirror）", () => {
  const plan = planFont("LXGW WenKai");
  assert.equal(plan?.kind, "cjk-css");
  assert.match((plan as { href: string }).href, /npmmirror/);
});

test("其余家族走 Google，权重统一为并集且只出现一次", () => {
  const plan = planFont("Lato");
  assert.equal(plan?.kind, "google");
  const href = (plan as { href: string }).href;
  assert.match(href, /wght@400;500;600;700/);
  assert.equal(href.split("wght@").length, 2, href);
  assert.deepEqual([...CANONICAL_WEIGHTS], ["400", "500", "600", "700"]);
});

test("同一家族的方案是确定的（同输入同输出）", () => {
  const a = planFont("Lato");
  const b = planFont("Lato");
  assert.deepEqual(a, b);
});

test("空值与非字符串返回 null", () => {
  assert.equal(planFont(""), null);
  assert.equal(planFont("   "), null);
  assert.equal(planFont(undefined as unknown as string), null);
});

test("拍平表覆盖三类特例，供内联脚本使用", () => {
  const table = buildPlanTable();
  assert.ok(table.local.includes("Inter"), "本地清单应包含 Inter");
  assert.ok(table.system.includes("Georgia"), "系统表应包含 Georgia");
  assert.ok(table.system.includes("PingFang SC"), "系统表应包含系统中文家族");
  assert.equal(table.cjkCss["LXGW WenKai"]!.includes("npmmirror"), true);
  // CJK 特例优先于本地/系统表，避免两处都注入
  for (const family of Object.keys(table.cjkCss)) {
    assert.equal(table.local.includes(family), false, family);
    assert.equal(table.system.includes(family), false, family);
  }
});
