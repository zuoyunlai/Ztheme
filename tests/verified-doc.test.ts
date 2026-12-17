import assert from "node:assert/strict";
import { test } from "node:test";

import { badgeStateOfReport } from "../utils/theme-verified";
import {
  buildVerifiedDoc,
  fingerprintOf,
  type A11yLike,
  type VerificationLike,
} from "../utils/verified-doc";

const baseReport = (overrides: Partial<VerificationLike> = {}): VerificationLike => ({
  ok: false,
  contrast: { ok: true, fails: [], unknown: [], accepted: [], expired: [] },
  rules: { ok: true, basis: "curated", failed: [] },
  cjk: { ok: true, checks: [] },
  ...overrides,
});

const a11y: A11yLike = {
  audited: true,
  generatedAt: "2026-12-01T00:00:00.000Z",
  light: { nodes: 10 },
  dark: { nodes: 10 },
  nodes: 20,
};

function buildDoc(overrides: Record<string, unknown> = {}) {
  return buildVerifiedDoc({
    slug: "aurora",
    generatedAt: "2026-12-08T00:00:00.000Z",
    commit: "abc1234",
    checks: { version: "2026-12-08", boundary: 4.5, apca: { version: "0.1.9" } },
    report: baseReport({ ok: true }),
    a11y,
    ...overrides,
  });
}

test("ok 的报告直接是 verified，不看 unknown 列表", () => {
  assert.equal(badgeStateOfReport(baseReport({ ok: true })), "verified");
});

test("对比度或规则失败判 failing", () => {
  assert.equal(
    badgeStateOfReport(
      baseReport({ contrast: { ok: false, fails: ["foreground/background"], unknown: [], accepted: [], expired: [] } })
    ),
    "failing"
  );
  assert.equal(
    badgeStateOfReport(baseReport({ rules: { ok: false, basis: "derived", failed: ["radius"] } })),
    "failing"
  );
});

test("只有 CJK 失败也判 failing", () => {
  assert.equal(badgeStateOfReport(baseReport({ cjk: { ok: false, checks: [] } })), "failing");
});

test("没有硬失败但有 unknown 时判 unverified", () => {
  assert.equal(
    badgeStateOfReport(
      baseReport({ contrast: { ok: false, fails: [], unknown: ["card/card-foreground"], accepted: [], expired: [] } })
    ),
    "unverified"
  );
});

test("构造器原样搬运结论并引用 checks 版本与边界", () => {
  const doc = buildDoc();

  assert.equal(doc.schema, "ztheme.verified/1");
  assert.equal(doc.badgeState, "verified");
  assert.equal(doc.source.commit, "abc1234");
  assert.equal(doc.source.checksVersion, "2026-12-08");
  assert.equal(doc.source.apcaVersion, "0.1.9");
  assert.equal(doc.contrast.boundary, 4.5);
  assert.equal(doc.a11y, a11y);
  assert.match(doc.reproduce, /\/r\/check/);
  assert.match(doc.reproduce, /\/r\/themes\/aurora/);
});

test("缺少版本信息时回落到 unknown，而不是 undefined 字符串", () => {
  const doc = buildDoc({ checks: {} });
  assert.equal(doc.source.checksVersion, "unknown");
  assert.equal(doc.source.apcaVersion, "unknown");
  assert.equal(doc.contrast.boundary, undefined);
});

test("指纹稳定、忽略自身字段、且对内容与键序都敏感（键序不敏感）", () => {
  const doc = buildDoc();
  const first = fingerprintOf(doc);
  assert.match(first, /^[0-9a-f]{32}$/);
  assert.equal(fingerprintOf(doc), first);
  assert.equal(fingerprintOf({ ...doc, fingerprint: "deadbeef" }), first);

  assert.notEqual(fingerprintOf(buildDoc({ slug: "other" })), first);

  // 同一份内容按不同插入顺序重建，稳定序列化后指纹不变
  const reordered = {
    ...doc,
    a11y: {
      nodes: a11y.nodes,
      dark: a11y.dark,
      light: a11y.light,
      generatedAt: a11y.generatedAt,
      audited: a11y.audited,
    },
  };
  assert.equal(fingerprintOf(reordered), first);
});
