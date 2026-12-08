import assert from "node:assert/strict";
import { test } from "node:test";

import {
  failedFontFamilies,
  fontRegistrySnapshot,
  getFontEntry,
  loadFont,
} from "../utils/fonts/registry";

test("空家族名返回 null，不会写入注册表", () => {
  assert.equal(loadFont(""), null);
  assert.equal(loadFont("   "), null);
  assert.equal(getFontEntry(""), undefined);
});

test("自托管家族在无 DOM 环境按 local 方案登记为 pending", () => {
  const entry = loadFont("Inter");

  assert.ok(entry);
  assert.equal(entry.plan.kind, "local");
  assert.equal(entry.status, "pending");
  assert.match(entry.href ?? "", /\.css$/);
});

test("同一家族只登记一次，前后空白归一后命中缓存", () => {
  const first = loadFont("Inter");
  const second = loadFont("  Inter  ");

  assert.equal(first, second);
  assert.equal(getFontEntry("Inter"), first);
});

test("未自托管的家族走 Google 方案，未加载过的家族查不到", () => {
  const entry = loadFont("Brand New Display");
  assert.ok(entry);
  assert.equal(entry.plan.kind, "google");
  assert.match(entry.href ?? "", /^https:\/\/fonts\.googleapis\.(com|cn)\/css2\?/);

  assert.equal(getFontEntry("Never Loaded Family"), undefined);
});

test("快照是副本，改动快照不影响内部状态与失败清单", () => {
  loadFont("Inter");

  const snapshot = fontRegistrySnapshot();
  const inter = snapshot.find((entry) => entry.family === "Inter");
  assert.ok(inter);
  inter.status = "failed";

  assert.equal(getFontEntry("Inter")?.status, "pending");
  assert.deepEqual(failedFontFamilies(), []);
});
