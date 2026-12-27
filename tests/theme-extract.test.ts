import assert from "node:assert/strict";
import test from "node:test";

import { isBlockedHostname, isPrivateIp } from "../lib/safe-fetch";
import {
  extractInlineStyles,
  extractStylesheetHrefs,
  extractThemeSignals,
} from "../lib/theme-extract-signals";

test("SSRF 防护识别私网地址与本机域名", () => {
  for (const ip of [
    "127.0.0.1",
    "10.1.2.3",
    "192.168.1.1",
    "172.16.0.1",
    "169.254.169.254",
    "::1",
    "fd00::1",
  ]) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  assert.equal(isPrivateIp("8.8.8.8"), false);
  assert.equal(isPrivateIp("2606:4700:4700::1111"), false);

  for (const host of [
    "localhost",
    "foo.localhost",
    "intranet.local",
    "metadata.google.internal",
    "127.0.0.1",
  ]) {
    assert.equal(isBlockedHostname(host), true, host);
  }
  assert.equal(isBlockedHostname("example.com"), false);
});

/**
 * R-07：网段表补齐。
 *
 * 改动前漏了 100.64.0.0/10——**阿里云元数据 100.100.100.200 正落在这一段**，
 * 也就是说「只解析一次、校验一次」的旧实现对这条最常见的云元数据地址是敞开的。
 * 另外还漏了基准测试段、保留段与几个 IPv6 隧道/转换地址。
 */
test("SSRF 网段表覆盖云元数据、保留段与 IPv6 特殊地址", () => {
  const blocked = [
    // CGNAT：含阿里云 100.100.100.200 与 Tailscale 100.100.100.100
    "100.100.100.200",
    "100.64.0.1",
    "100.127.255.255",
    // 基准测试 / 保留 / 文档
    "198.18.0.1",
    "198.19.255.255",
    "240.0.0.1",
    "192.0.0.1",
    "192.0.2.1",
    "198.51.100.1",
    "203.0.113.1",
    // 组播与 0/8
    "224.0.0.1",
    "0.0.0.0",
    // IPv6：唯一本地、链路本地、6to4、Teredo、NAT64、IPv4-mapped
    "fc00::1",
    "fd00::1",
    "fe80::1",
    "feb0::1",
    "2002:7f00:1::1",
    "2001:0:4136:e378::1",
    "64:ff9b::1.2.3.4",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    // IPv4-mapped 的十六进制写法：只看字符串前缀会漏
    "::ffff:7f00:1",
    "::ffff:a00:1",
    "0:0:0:0:0:ffff:7f00:1",
    "0:0:0:0:0:ffff:127.0.0.1",
    // IPv4-compatible（已废弃，但操作系统仍按 v4 建连）
    "::127.0.0.1",
  ];
  for (const ip of blocked) {
    assert.equal(isPrivateIp(ip), true, ip);
  }

  // 公网地址不能被误伤
  for (const ip of [
    "8.8.8.8",
    "1.1.1.1",
    "93.184.216.34",
    "2606:4700:4700::1111",
    "2001:4860:4860::8888",
    // 公网 IPv4-mapped 不应被误伤（点分与十六进制两种写法）
    "::ffff:8.8.8.8",
    "::ffff:808:808",
  ]) {
    assert.equal(isPrivateIp(ip), false, ip);
  }
});

/**
 * 审计报告 20261207 的待核实项：`::ffff:7f00:1` 与 `::ffff:127.0.0.1`
 * 是同一条地址，旧实现去掉 `::ffff:` 后拿到 `7f00:1`，按 IPv6 前缀匹配
 * 判定为公网——攻击者控制 DNS 返回这条 AAAA 就能打到回环。
 */
test("IPv4-mapped 的十六进制写法与点分写法判定一致", () => {
  const pairs: Array<[string, string]> = [
    ["::ffff:7f00:1", "::ffff:127.0.0.1"],
    ["::ffff:a00:1", "::ffff:10.0.0.1"],
    ["::ffff:c0a8:101", "::ffff:192.168.1.1"],
    ["0:0:0:0:0:ffff:7f00:1", "::ffff:127.0.0.1"],
    ["::ffff:808:808", "::ffff:8.8.8.8"],
  ];
  for (const [hex, dotted] of pairs) {
    assert.equal(isPrivateIp(hex), isPrivateIp(dotted), `${hex} vs ${dotted}`);
  }
  assert.equal(isPrivateIp("::ffff:7f00:1"), true);
  assert.equal(isPrivateIp("::ffff:808:808"), false);
});

test("带方括号的 IPv6 字面量主机名也要判私网", () => {
  assert.equal(isBlockedHostname("[::1]"), true);
  assert.equal(isBlockedHostname("[::ffff:7f00:1]"), true);
  assert.equal(isBlockedHostname("[2606:4700:4700::1111]"), false);
});

test("从 CSS 提取变量、颜色与字体，并按出现频率排序", () => {
  const css = `
    :root {
      --background: #ffffff;
      --foreground: oklch(0.2 0 0);
      --primary: #3b82f6;
      --primary-foreground: #ffffff;
      --font-sans: Inter, sans-serif;
    }
    .btn { background: #3b82f6; color: rgb(17 17 17); }
    .ghost { color: #ffffff; font-family: "DM Sans", sans-serif; }
  `;

  const signals = extractThemeSignals([css]);
  assert.equal(signals.variables.background, "#ffffff");
  assert.equal(signals.variables["primary-foreground"], "#ffffff");
  assert.equal(signals.colors[0], "#ffffff");
  assert.ok(signals.colors.includes("#3b82f6"));
  assert.ok(signals.colors.includes("rgb(17 17 17)"));
  assert.ok(signals.fonts.some((font) => font.includes("Inter")));
  assert.ok(signals.fonts.some((font) => font.includes("DM Sans")));
});

test("只收集内联样式与同源样式表链接", () => {
  const html = `
    <style>:root { --background: #fff; }</style>
    <link rel="stylesheet" href="/app.css">
    <link rel="stylesheet" href="https://cdn.example.com/x.css">
    <link rel="stylesheet" href="https://site.test/other.css">
  `;

  assert.deepEqual(extractInlineStyles(html), [":root { --background: #fff; }"]);
  assert.deepEqual(extractStylesheetHrefs(html, "https://site.test/page"), [
    "https://site.test/app.css",
    "https://site.test/other.css",
  ]);
});

test("颜色计数 Map 有上限：极端页面不放大排序成本", async () => {
  const { MAX_TRACKED_COLORS } = await import("../lib/theme-extract-signals");

  // 1000 种互不相同的颜色：只跟踪前 MAX_TRACKED_COLORS 种，结果仍按上限截断
  const distinct = Array.from({ length: 1000 }, (_, i) => "#" + i.toString(16).padStart(6, "0"));
  const signals = extractThemeSignals([distinct.join(" ")]);
  assert.ok(signals.colors.length <= 60);
  assert.ok(signals.colors.length > 0);

  // 超过跟踪上限后出现的新颜色不再入账
  const beyond = "#" + (MAX_TRACKED_COLORS + 50).toString(16).padStart(6, "0");
  assert.equal(signals.colors.includes(beyond), false);

  // 已入账的颜色仍会继续累加：重复出现后排到首位
  const repeated = extractThemeSignals([distinct.join(" ") + " " + Array(10).fill("#000000").join(" ")]);
  assert.equal(repeated.colors[0], "#000000");
});
