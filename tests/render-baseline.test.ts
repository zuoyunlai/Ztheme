import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBaseline, compareWithBaseline, engineCompatible } from "../render/src/baseline.mjs";

function finding(signature: string, status: string) {
  return {
    signature,
    status,
    ruleId: "RR-1.contrast.composited",
    routeId: "home",
    path: "/",
    state: "default",
    viewport: "desktop",
    colorScheme: "light",
    locator: { selector: "p", textSample: "x" },
  };
}

test("基线只保存签名/状态/定位，不保存度量值；签名集合稳定", () => {
  const report = { engine: { version: "0.1.0", contract: "ztheme.render-contract/1" }, findings: [finding("sig-a", "pass"), finding("sig-b", "fail")] };
  const bl = buildBaseline(report, { createdAt: "2026-12-27T00:00:00Z" });
  assert.equal(bl.schema, "ztheme.render-baseline/1");
  assert.equal(bl.createdAt, "2026-12-27T00:00:00Z");
  assert.deepEqual(Object.keys(bl.findings).sort(), ["sig-a", "sig-b"]);
  assert.equal(bl.findings["sig-b"]!.status, "fail");
  assert.equal("measured" in bl.findings["sig-b"]!, false);
});

test("对比语义：新增退化 / 已修复 / 持续失败 / 新增未知 / 消失的旧失败只算 resolved", () => {
  const baseline = {
    findings: {
      "sig-fixed": { status: "fail" },
      "sig-persisting": { status: "fail" },
      "sig-ok": { status: "pass" },
      "sig-vanished": { status: "fail" },
    },
  };
  const report = {
    findings: [
      finding("sig-fixed", "pass"),
      finding("sig-persisting", "fail"),
      finding("sig-ok", "fail"),
      finding("sig-new-fail", "fail"),
      finding("sig-new-unknown", "unknown"),
    ],
  };
  const diff = compareWithBaseline(report, baseline);
  assert.equal(diff.counts.fixed, 1);
  assert.equal(diff.counts.persisting, 1);
  assert.equal(diff.counts.newRegressions, 2); // sig-ok pass→fail 与 sig-new-fail
  assert.equal(diff.counts.newUnknown, 1);
  assert.equal(diff.counts.resolved, 1); // sig-vanished 不算 fixed
  assert.deepEqual([...diff.fixed], ["sig-fixed"]);
  assert.ok(diff.regressions.includes("sig-new-fail"));
  assert.ok(diff.regressions.includes("sig-ok"));
});

test("引擎版本兼容：major.minor 相同才允许对比", () => {
  assert.equal(engineCompatible("0.1.0", "0.1.9"), true);
  assert.equal(engineCompatible("0.1.0", "0.2.0"), false);
  assert.equal(engineCompatible("", "0.1.0"), false);
});
