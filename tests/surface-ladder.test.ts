import assert from "node:assert/strict";
import test from "node:test";

import contract from "../data/surface-ladder.json";
import {
  evaluateSurfaceLadder,
  oklabLightness,
  summarize,
  type SurfaceLadderContract,
} from "../utils/surface-ladder";
import { defaultPresets } from "../utils/theme-presets";

const baseContract: SurfaceLadderContract = {
  tolerance: 0.008,
  layers: ["background", "card", "popover"],
};

/** 造一套只有一个预设的入参，形状与 theme-presets 的 styles 一致。 */
const one = (light: Record<string, string>, dark: Record<string, string>) => ({
  probe: { styles: { light, dark } },
});

test("oklabLightness 认 hex 与 oklch，别的写法明确返回 null", () => {
  assert.ok(Math.abs((oklabLightness("#ffffff") as number) - 1) < 1e-6);
  assert.ok(Math.abs(oklabLightness("#000000") as number) < 1e-6);
  assert.ok(Math.abs((oklabLightness("oklch(0.99 0 0)") as number) - 0.99) < 1e-9);
  // 百分比写法与 0 到 1 的写法等价
  assert.ok(Math.abs((oklabLightness("oklch(99% 0 0)") as number) - 0.99) < 1e-9);
  // 3 位 hex 是 #rgb，展开成 #rrggbb 后判定
  assert.ok(Math.abs((oklabLightness("#fff") as number) - 1) < 1e-6);
  assert.equal(oklabLightness("var(--card)"), null);
  assert.equal(oklabLightness("color-mix(in oklab, #fff, #000)"), null);
  assert.equal(oklabLightness(undefined), null);
});

test("倒置会被判成 error：卡片提亮、浮层又跑到卡片另一侧", () => {
  const result = evaluateSurfaceLadder(
    one(
      { background: "#ffffff", card: "#f8f8f8", popover: "#ffffff" },
      { background: "#202020", card: "#303030", popover: "#101010" }
    ),
    baseContract
  );
  const errors = summarize(result.findings).errors;
  assert.equal(errors.length, 1);
  assert.equal(errors[0].rule, "reversal");
  assert.equal(errors[0].mode, "dark");
  assert.equal(errors[0].pair, "card:popover");
});

test("浮层回到页面平面不算倒置（浮层与底色同值是边框分层的常规做法）", () => {
  const result = evaluateSurfaceLadder(
    one(
      { background: "#ffffff", card: "#f0f0f0", popover: "#ffffff" },
      { background: "#202020", card: "#303030", popover: "#202020" }
    ),
    baseContract
  );
  assert.equal(summarize(result.findings).errors.length, 0);
});

test("深色模式下卡片比底色更暗会报 dark-sunken", () => {
  const result = evaluateSurfaceLadder(
    one(
      { background: "#ffffff", card: "#ffffff", popover: "#ffffff" },
      { background: "#303030", card: "#202020", popover: "#303030" }
    ),
    baseContract
  );
  const errors = summarize(result.findings).errors;
  assert.equal(errors.length, 1);
  assert.equal(errors[0].rule, "dark-sunken");
  assert.equal(errors[0].pair, "background:card");
});

test("写了两个值却看不出台阶只提示，不阻断", () => {
  const result = evaluateSurfaceLadder(
    one(
      { background: "#fafafa", card: "#fafafa", popover: "#fbfbfb" },
      { background: "#202020", card: "#303030", popover: "#303030" }
    ),
    baseContract
  );
  const stats = summarize(result.findings);
  assert.equal(stats.errors.length, 0);
  assert.equal(stats.warns.length, 1);
  assert.equal(stats.warns[0].rule, "invisible-step");
  assert.equal(stats.warns[0].pair, "card:popover");
});

test("声明分档：accepted 只记录、open 算待修、失效声明单列", () => {
  const dark = { background: "#202020", card: "#303030", popover: "#101010" };
  const light = { background: "#ffffff", card: "#f8f8f8", popover: "#ffffff" };

  const accepted = summarize(
    evaluateSurfaceLadder(one(light, dark), {
      ...baseContract,
      deviations: [
        {
          slug: "probe",
          mode: "dark",
          pair: "card:popover",
          status: "accepted",
          reason: "合成用例",
        },
      ],
    }).findings
  );
  assert.equal(accepted.errors.length, 0);
  assert.equal(accepted.accepted.length, 1);
  assert.equal(accepted.accepted[0].level, "info");

  const open = summarize(
    evaluateSurfaceLadder(one(light, dark), {
      ...baseContract,
      deviations: [
        { slug: "probe", mode: "dark", pair: "card:popover", status: "open", reason: "合成用例" },
      ],
    }).findings
  );
  assert.equal(open.errors.length, 0);
  assert.equal(open.open.length, 1);
  assert.equal(open.open[0].level, "warn");

  const stale = summarize(
    evaluateSurfaceLadder(one(light, dark), {
      ...baseContract,
      deviations: [
        {
          slug: "probe",
          mode: "light",
          pair: "card:popover",
          status: "accepted",
          reason: "这条不该再命中",
        },
      ],
    }).findings
  );
  assert.equal(stale.stale.length, 1);
  assert.equal(stale.stale[0].rule, "stale-declaration");
});

test("读不出明度的令牌会记 unparsable，而不是当成关系成立", () => {
  const result = evaluateSurfaceLadder(
    one(
      { background: "#ffffff", card: "color-mix(in oklab, #fff, #000)", popover: "#fafafa" },
      { background: "#202020", card: "#303030", popover: "#303030" }
    ),
    baseContract
  );
  const stats = summarize(result.findings);
  assert.equal(stats.errors.length, 0);
  assert.ok(stats.warns.some((f) => f.rule === "unparsable"));
});

test("真实现状：42 套里没有未声明的关系破坏，也没有待修项，两条已接受偏离都在声明里", () => {
  const result = evaluateSurfaceLadder(
    defaultPresets as unknown as Record<
      string,
      { styles?: { light?: Record<string, unknown>; dark?: Record<string, unknown> } }
    >,
    contract as SurfaceLadderContract
  );
  const stats = summarize(result.findings);

  const expected = Object.keys(defaultPresets).length;
  assert.equal(result.presets, expected);
  // 每个预设都该有 light/dark 两套；少一套说明有预设缺模式，判定会被静默漏掉
  assert.equal(result.cases, expected * 2);
  // 有任何令牌读不出明度就说明判定被悄悄跳过，必须当失败看
  assert.equal(stats.warns.filter((f) => f.rule === "unparsable").length, 0);
  // 未声明的破坏必须为零：门禁默认就是靠这条保持真绿
  assert.deepEqual(
    stats.errors.map((f) => f.slug + "[" + f.mode + "]"),
    []
  );
  // 待修必须清零：新冒出来的倒置要么改数据，要么写成声明，不能停在报告里
  assert.deepEqual(
    stats.open.map((f) => f.slug + "[" + f.mode + "]"),
    []
  );
  assert.deepEqual(stats.accepted.map((f) => f.slug + "[" + f.mode + "]").sort(), [
    "catppuccin[light]",
    "starry-night[light]",
  ]);
  assert.equal(stats.stale.length, 0);
});
