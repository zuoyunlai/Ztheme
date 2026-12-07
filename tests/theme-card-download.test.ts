import assert from "node:assert/strict";
import test from "node:test";

import { defaultPresets } from "../utils/theme-presets";
import {
  buildThemeCardMarkdown,
  downloadTextFile,
  themeCardFilename,
} from "../utils/theme-card-download";

const presets = defaultPresets as unknown as Record<string, { label?: string; styles: never }>;

test("文件名带 slug 与日期；非法 slug 退化成 custom", () => {
  const now = new Date("2026-11-28T05:00:00Z");
  assert.equal(themeCardFilename("vintage-paper", now), "ztheme-card-vintage-paper-2026-11-28.md");
  assert.equal(themeCardFilename(null, now), "ztheme-card-custom-2026-11-28.md");
  assert.equal(themeCardFilename("../../etc/passwd", now), "ztheme-card-custom-2026-11-28.md");
  assert.equal(themeCardFilename("UPPER", now), "ztheme-card-custom-2026-11-28.md");
});

test("导出的 Markdown 含定位、两级约束与来源标注（derived）", () => {
  const p = presets["vintage-paper"]!;
  const md = buildThemeCardMarkdown({ slug: "vintage-paper", label: p.label, styles: p.styles });
  assert.ok(md.startsWith("# Vintage Paper（vintage-paper）"));
  assert.ok(md.includes("## 硬约束（脚本可复算）"));
  assert.ok(md.includes("## 建议（不是硬约束）"));
  assert.ok(md.includes("来源：编辑器当前状态（规则 derived"));
});

test("未保存的草稿也能导出：未知 slug 不崩，标题用 label", () => {
  const md = buildThemeCardMarkdown({
    slug: "my-draft",
    label: "我的草稿",
    styles: { light: { primary: "#123456" }, dark: {} } as never,
  });
  assert.ok(md.startsWith("# 我的草稿（my-draft）"));
  assert.ok(md.includes("primary"));
});

test("没有 DOM 时 downloadTextFile 返回 false 而不是抛", () => {
  assert.equal(downloadTextFile("a.md", "# hi"), false);
});
