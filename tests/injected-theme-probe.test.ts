import assert from "node:assert/strict";
import test from "node:test";

import { PROBE_KEYS, probeInjectedTheme } from "../utils/injected-theme-probe";

/**
 * 注入主题后的回读校验：写入成功 ≠ 生效。
 * 只比较调用方传入的「计算值」与期望值，不碰 DOM；比较前归一化空白、大小写
 * 与逗号写法，避免 oklch(0.98 0.01 90) / OKLCH(0.98, 0.01, 90) 这类同义不同形误报。
 */

const expected = {
  background: "oklch(0.98 0.01 90)",
  foreground: "#111111",
  primary: "#2a6df4",
};

test("全部一致：ok 且 checked 只统计实际给值的键", () => {
  const computed: Record<string, string> = {
    background: "oklch(0.98 0.01 90)",
    foreground: "#111111",
    primary: "#2a6df4",
  };
  const result = probeInjectedTheme((key) => computed[key] ?? "", expected);
  assert.deepEqual(result, { ok: true, checked: 3, mismatches: [] });
});

test("大小写、空白与逗号写法差异不算不一致", () => {
  const result = probeInjectedTheme(
    (key) => (key === "background" ? " OKLCH(0.98,  0.01, 90) " : ""),
    { background: "oklch(0.98 0.01 90)" }
  );
  assert.equal(result.ok, true);
  assert.equal(result.checked, 1);
});

test("计算值为空：报「未写入」，而不是当作 0 值通过", () => {
  const result = probeInjectedTheme(() => "", { primary: "#2a6df4" });
  assert.equal(result.ok, false);
  assert.equal(result.checked, 1);
  assert.match(result.mismatches[0]!, /primary：未写入/);
});

test("值不一致：同时给出期望与实得（已归一化）", () => {
  const result = probeInjectedTheme(
    (key) => (key === "primary" ? "#FF0000" : ""),
    { primary: "#2a6df4" }
  );
  assert.equal(result.ok, false);
  assert.match(result.mismatches[0]!, /primary：期望 #2a6df4，实得 #ff0000/);
});

test("非字符串与空白期望值跳过，不参与统计", () => {
  const result = probeInjectedTheme(
    () => "anything",
    { primary: 42, background: "   ", foreground: "#111111" }
  );
  assert.equal(result.checked, 1);
  assert.equal(result.ok, false); // foreground 期望有值但计算值为 "anything"
});

test("探测键覆盖 5 组配对 + 容器底色，且无重复", () => {
  assert.equal(PROBE_KEYS.length, 10);
  assert.equal(new Set(PROBE_KEYS).size, PROBE_KEYS.length);
  for (const key of ["background", "card-foreground", "popover", "primary-foreground"]) {
    assert.ok(PROBE_KEYS.includes(key as (typeof PROBE_KEYS)[number]), key);
  }
});
