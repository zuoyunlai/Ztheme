import assert from "node:assert/strict";
import { test } from "node:test";

import { applyDeviations, type DeviationLedger } from "../utils/a11y-deviations";
import type { ContrastItem } from "../utils/contrast-check";

const fail = (scope: string, fg: string, bg: string, ratio = 3.2): ContrastItem => ({
  scope,
  fg,
  bg,
  ratio,
  min: 4.5,
  boundary: 2.6,
  tier: "text",
  outcome: "fail",
});

const future = "2999-01-01";
const past = "2020-01-01";

const ledgerWith = (items: { pair: string; mode: "light" | "dark"; reason?: string }[], reviewBy = future): DeviationLedger => ({
  contractVersion: 2,
  themes: {
    demo: {
      reviewBy,
      items: items.map((i) => ({ ...i, reason: i.reason ?? "保品牌色" })),
    },
  },
});

test("空台账：所有失败都算真失败", () => {
  const out = applyDeviations("demo", [fail("light", "primary-foreground", "primary")], { contractVersion: 2, themes: {} });
  assert.equal(out.effectiveFails.length, 1);
  assert.equal(out.accepted.length, 0);
  assert.equal(out.expired.length, 0);
});

test("命中未过期：进 accepted，不再阻断", () => {
  const ledger = ledgerWith([{ pair: "primary-foreground/primary", mode: "light" }]);
  const out = applyDeviations("demo", [fail("light", "primary-foreground", "primary")], ledger);
  assert.deepEqual(out.effectiveFails, []);
  assert.equal(out.accepted.length, 1);
  assert.match(out.accepted[0]!, /保品牌色/);
});

test("台账过期：仍算失败，并单独列出", () => {
  const ledger = ledgerWith([{ pair: "primary-foreground/primary", mode: "light" }], past);
  const out = applyDeviations("demo", [fail("light", "primary-foreground", "primary")], ledger);
  assert.equal(out.effectiveFails.length, 1);
  assert.equal(out.expired.length, 1);
  assert.match(out.expired[0]!, /已过期/);
});

test("配对或模式对不上：不豁免", () => {
  const ledger = ledgerWith([{ pair: "primary-foreground/primary", mode: "dark" }]);
  const out = applyDeviations("demo", [fail("light", "primary-foreground", "primary")], ledger);
  assert.equal(out.effectiveFails.length, 1);
  assert.equal(out.accepted.length, 0);
});

test("品牌集不豁免：scope 不是 light/dark 的失败一律算真失败", () => {
  const ledger = ledgerWith([{ pair: "primary-foreground/primary", mode: "light" }]);
  const out = applyDeviations("demo", [fail("brand:acme light", "primary-foreground", "primary")], ledger);
  assert.equal(out.effectiveFails.length, 1);
  assert.equal(out.accepted.length, 0);
});

test("空理由的条目不被接受", () => {
  const ledger = ledgerWith([{ pair: "primary-foreground/primary", mode: "light", reason: "  " }]);
  const out = applyDeviations("demo", [fail("light", "primary-foreground", "primary")], ledger);
  assert.equal(out.effectiveFails.length, 1);
});

test("warn / unknown 不参与豁免", () => {
  const ledger = ledgerWith([{ pair: "card-foreground/card", mode: "light" }]);
  const warn: ContrastItem = { ...fail("light", "card-foreground", "card"), outcome: "warn", ratio: 2.8 };
  const out = applyDeviations("demo", [warn], ledger);
  assert.equal(out.effectiveFails.length, 0);
  assert.equal(out.accepted.length, 0);
});
