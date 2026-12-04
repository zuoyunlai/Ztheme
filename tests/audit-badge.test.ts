import assert from "node:assert/strict";
import test from "node:test";

import { AUDIT_BADGE_STATES, renderAuditBadgeSvg, sanitizeBadgeLabel } from "../utils/audit-badge";
import { AUDIT_STATE_COPY } from "../utils/audit-status";

test("三态分别使用约定的颜色与文案", () => {
  const verified = renderAuditBadgeSvg({ state: "verified" });
  const unverified = renderAuditBadgeSvg({ state: "unverified" });
  const failing = renderAuditBadgeSvg({ state: "failing" });

  assert.match(verified, /#4c1/);
  assert.match(verified, />verified</);
  assert.match(unverified, /#dfb317/);
  assert.match(unverified, />unverified</);
  assert.match(failing, /#e05d44/);
  assert.match(failing, />failing</);
  assert.deepEqual(AUDIT_BADGE_STATES.sort(), ["failing", "unverified", "verified"]);
});

test("SVG 带 role 与 title / desc", () => {
  const svg = renderAuditBadgeSvg({ state: "verified" });
  assert.match(svg, /role="img"/);
  assert.match(svg, /<title>.+<\/title>/);
  assert.match(svg, /<desc>.+<\/desc>/);
});

test("SVG 可访问名与 title / desc 使用同一状态文案", () => {
  for (const state of AUDIT_BADGE_STATES) {
    const meta = AUDIT_STATE_COPY[state];
    const stateTitle = `${meta.text}（${meta.detail}）`;
    const title = `ztheme: ${stateTitle}`;
    const svg = renderAuditBadgeSvg({ state });

    assert.ok(svg.includes(`aria-label="${title}"`));
    assert.ok(svg.includes(`<title>${title}</title>`));
    assert.ok(svg.includes(`<desc>Ztheme 契约自检：${stateTitle}</desc>`));
  }
});

test("label 白名单：非法值回落到 ztheme", () => {
  assert.equal(sanitizeBadgeLabel("my-theme"), "my-theme");
  assert.equal(sanitizeBadgeLabel("Acme UI"), "Acme UI");
  assert.equal(sanitizeBadgeLabel("<script>"), "ztheme");
  assert.equal(sanitizeBadgeLabel("中文"), "ztheme");
  assert.equal(sanitizeBadgeLabel("a".repeat(33)), "ztheme");
  assert.equal(sanitizeBadgeLabel(""), "ztheme");
  assert.equal(sanitizeBadgeLabel(null), "ztheme");
});

test("label 不允许与三态文案相同", () => {
  assert.equal(sanitizeBadgeLabel("verified"), "ztheme");
  assert.equal(sanitizeBadgeLabel("Verified"), "ztheme");
  assert.equal(sanitizeBadgeLabel("failing"), "ztheme");
});

test("注入尝试不会出现在输出里", () => {
  const svg = renderAuditBadgeSvg({ label: "</text><script>alert(1)</script>", state: "verified" });
  assert.ok(!svg.includes("<script"));
  assert.match(svg, />ztheme</);
});

test("flat-square 不输出圆角", () => {
  assert.match(renderAuditBadgeSvg({ state: "verified" }), /rx="3"/);
  assert.ok(!renderAuditBadgeSvg({ state: "verified", style: "flat-square" }).includes("rx="));
});

test("target 只有 http(s) 才包 <a>，javascript: 被忽略", () => {
  const linked = renderAuditBadgeSvg({ state: "verified", target: "https://example.com/verified" });
  assert.ok(linked.includes("<a href=\"https://example.com/verified\""), linked.slice(0, 120));
  assert.ok(linked.includes("rel=\"noopener noreferrer\""));
  const injected = renderAuditBadgeSvg({ state: "verified", target: "javascript:alert(1)" });
  assert.ok(!injected.includes("<a"), "javascript: 协议不得生成链接");
  const plain = renderAuditBadgeSvg({ state: "verified" });
  assert.ok(!plain.includes("<a"));
});
