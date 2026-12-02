import assert from "node:assert/strict";
import test from "node:test";

import { isBlockedHostname, isPrivateIp } from "../lib/safe-fetch";
import {
  extractInlineStyles,
  extractStylesheetHrefs,
  extractThemeSignals,
} from "../lib/theme-extract-signals";

test("SSRF 防护识别私网地址与本机域名", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.16.0.1", "169.254.169.254", "::1", "fd00::1"]) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  assert.equal(isPrivateIp("8.8.8.8"), false);
  assert.equal(isPrivateIp("2606:4700:4700::1111"), false);

  for (const host of ["localhost", "foo.localhost", "intranet.local", "metadata.google.internal", "127.0.0.1"]) {
    assert.equal(isBlockedHostname(host), true, host);
  }
  assert.equal(isBlockedHostname("example.com"), false);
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
