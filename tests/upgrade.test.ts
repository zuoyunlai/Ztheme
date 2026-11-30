import assert from "node:assert/strict";
import test from "node:test";

import { contrastImpact, diffTokens, localDrift, summarizeChanges } from "../cli/upgrade.mjs";

test("diffTokens 逐项列出 light / dark 的增删改", () => {
  const changes = diffTokens(
    {
      light: { primary: "#111111", background: "#ffffff", radius: "0.5rem" },
      dark: { primary: "#eeeeee" },
    },
    {
      light: { primary: "#000000", accent: "#22aa88", radius: "0.5rem" },
      dark: { primary: "#eeeeee" },
    }
  );
  assert.deepEqual(changes, [
    { mode: "light", token: "accent", kind: "added", before: null, after: "#22aa88" },
    { mode: "light", token: "background", kind: "removed", before: "#ffffff", after: null },
    { mode: "light", token: "primary", kind: "changed", before: "#111111", after: "#000000" },
  ]);
});

test("summarizeChanges 按种类计数", () => {
  const summary = summarizeChanges([
    { mode: "light", token: "a", kind: "added" },
    { mode: "light", token: "b", kind: "removed" },
    { mode: "dark", token: "c", kind: "changed" },
    { mode: "dark", token: "d", kind: "changed" },
  ]);
  assert.deepEqual(summary, { added: 1, removed: 1, changed: 2, total: 4 });
});

test("contrastImpact 区分新出现与已修复的问题", () => {
  const impact = contrastImpact(
    { fails: ["light background/foreground=3.00"], warns: [], unknown: [] },
    {
      fails: ["light background/foreground=3.00", "dark card/card-foreground=2.00"],
      warns: ["light primary/primary-foreground（2.6–4.5 边界）"],
      unknown: ["dark card（无法解析的颜色）"],
    }
  );
  assert.deepEqual(impact.newFails, ["dark card/card-foreground=2.00"]);
  assert.deepEqual(impact.resolvedFails, []);
  assert.deepEqual(impact.newUnknown, ["dark card（无法解析的颜色）"]);
  assert.equal(impact.newWarns.length, 1);
});

test("仅比值变化不再被算成新增 + 修复", () => {
  const impact = contrastImpact(
    { fails: ["light background/foreground=3.00 < 4.5（正文级）"], warns: [], unknown: [] },
    { fails: ["light background/foreground=3.20 < 4.5（正文级）"], warns: [], unknown: [] }
  );
  assert.deepEqual(impact.newFails, []);
  assert.deepEqual(impact.resolvedFails, []);
});

test("问题消失时进入 resolved，而不是凭空新增", () => {
  const impact = contrastImpact(
    { fails: ["light a/b=2.00"], warns: [], unknown: ["dark b/c（无法解析的颜色）"] },
    { fails: [], warns: [], unknown: [] }
  );
  assert.deepEqual(impact.newFails, []);
  assert.deepEqual(impact.resolvedFails, ["light a/b=2.00"]);
  assert.deepEqual(impact.resolvedUnknown, ["dark b/c（无法解析的颜色）"]);
});

test("localDrift 只报本地与锁定值不同的令牌（手改检测）", () => {
  const drift = localDrift(
    { light: { primary: "#111111", radius: "0.5rem" }, dark: {} },
    { light: { primary: "#000000", radius: "0.5rem" }, dark: {} }
  );
  assert.deepEqual(drift, [
    { mode: "light", token: "primary", local: "#111111", locked: "#000000" },
  ]);
});

test("localDrift 把本地新增/删除的令牌也算差异，不给「应该没事」的余地", () => {
  const drift = localDrift(
    { light: { primary: "#111111", "font-mono": "Menlo, monospace" }, dark: {} },
    { light: { primary: "#111111" }, dark: { accent: "#222222" } }
  );
  assert.deepEqual(drift, [
    { mode: "light", token: "font-mono", local: "Menlo, monospace", locked: null },
    { mode: "dark", token: "accent", local: null, locked: "#222222" },
  ]);
});
