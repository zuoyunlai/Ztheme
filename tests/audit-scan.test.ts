import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import { auditProject, formatJson } from "../cli/audit.mjs";

const THEME = {
  slug: "fake",
  source: "test",
  tokens: {
    light: {
      background: "#ffffff",
      foreground: "#111111",
      primary: "#3b82f6",
      "muted-foreground": "#6b7280",
      border: "#e5e7eb",
    },
    dark: {
      background: "#111111",
      foreground: "#ffffff",
      primary: "#60a5fa",
    },
  },
};

function project(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "ztheme-audit-"));
  for (const [name, content] of Object.entries(files)) {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content, "utf8");
  }
  return {
    root,
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const SAMPLE = [
  "export function Page() {",
  "  return (",
  '    <div className="bg-[#3b82f6] p-[13px] rounded-[7px]">',
  '      <span style={{ color: "#666" }} />',
  '      <span className="text-[#123456] text-[13px]" />',
  '      <span className="p-[calc(1rem+2px)]" />',
  "    </div>",
  "  );",
  "}",
  "",
].join("\n");

test("扫出任意色值、任意尺寸与行内颜色", async () => {
  const { root, cleanup } = project({ "app/page.tsx": SAMPLE });
  try {
    const result = await auditProject({
      root,
      theme: THEME,
      now: new Date("2026-11-28T00:00:00Z"),
    });

    assert.equal(result.summary.files, 1);
    assert.deepEqual(result.findings.map((finding: { rule: string }) => finding.rule).sort(), [
      "no-arbitrary-color",
      "no-arbitrary-color",
      "no-arbitrary-size",
      "no-arbitrary-size",
      "no-inline-color",
    ]);

    const color = result.findings.find(
      (finding: { rule: string; value: string }) =>
        finding.rule === "no-arbitrary-color" && finding.value === "#3b82f6"
    );
    assert.ok(color, "应命中 bg-[#3b82f6]");
    assert.equal(color.suggestion, "--primary");
    assert.equal(color.file, "app/page.tsx");
    assert.ok(color.line >= 1 && color.column >= 1);

    const inline = result.findings.find(
      (finding: { rule: string; value: string }) => finding.rule === "no-inline-color"
    );
    assert.ok(inline, "应命中 style 里的颜色");
    assert.equal(inline.value, "#666");

    const calc = result.findings.find((finding: { value: string }) =>
      finding.value.includes("calc")
    );
    assert.equal(calc, undefined, "calc() 不是设计漂移，v1 不报");
  } finally {
    cleanup();
  }
});

test("行内抑制与 ignored 计数", async () => {
  const content = [
    "// ztheme-ignore-next-line no-arbitrary-color",
    '<div className="bg-[#3b82f6]" />',
    '<div className="p-[13px]" /> {/* ztheme-ignore no-arbitrary-size */}',
    '<div className="rounded-[7px]" />',
    "",
  ].join("\n");
  const { root, cleanup } = project({ "app/page.tsx": content });
  try {
    const result = await auditProject({ root, theme: THEME });
    assert.equal(result.summary.ignored, 2);
    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].rule, "no-arbitrary-size");
    assert.equal(result.findings[0].value, "7px");
  } finally {
    cleanup();
  }
});

test("severity 可覆盖为 error 或 off", async () => {
  const { root, cleanup } = project({ "app/page.tsx": SAMPLE });
  try {
    const strict = await auditProject({
      root,
      theme: THEME,
      severity: { "no-arbitrary-size": "error", "no-arbitrary-color": "off" },
    });
    assert.equal(strict.summary.errors, 2);
    assert.equal(
      strict.findings.some((finding: { rule: string }) => finding.rule === "no-arbitrary-color"),
      false
    );
    assert.equal(
      strict.findings.filter((finding: { severity: string }) => finding.severity === "error")
        .length,
      2
    );
  } finally {
    cleanup();
  }
});

test("include / exclude 控制扫描范围", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": '<div className="p-[13px]" />',
    "app/page.test.tsx": '<div className="p-[21px]" />',
    "lib/other.tsx": '<div className="p-[34px]" />',
  });
  try {
    const result = await auditProject({
      root,
      include: ["app", "lib"],
      exclude: ["**/*.test.tsx"],
      theme: THEME,
    });
    assert.deepEqual(
      result.findings.map((finding: { file: string; value: string }) => [
        finding.file,
        finding.value,
      ]),
      [
        ["app/page.tsx", "13px"],
        ["lib/other.tsx", "34px"],
      ]
    );
    assert.equal(result.summary.files, 2);
  } finally {
    cleanup();
  }
});

test("没有主题时仍扫描，但关闭建议", async () => {
  const { root, cleanup } = project({ "app/page.tsx": SAMPLE });
  try {
    const result = await auditProject({ root });
    assert.equal(result.theme.suggestions, false);
    assert.ok(result.findings.length > 0);
    for (const finding of result.findings) assert.equal(finding.suggestion, null);
  } finally {
    cleanup();
  }
});

test("裸色值规则默认关闭，显式打开后命中", async () => {
  const { root, cleanup } = project({
    "lib/colors.ts": 'export const brand = "#3b82f6";\n',
  });
  try {
    const off = await auditProject({ root, include: ["lib"], theme: THEME });
    assert.equal(off.findings.length, 0);

    const on = await auditProject({
      root,
      include: ["lib"],
      theme: THEME,
      severity: { "no-hardcoded-color": "warn" },
    });
    assert.equal(on.findings.length, 1);
    assert.equal(on.findings[0].rule, "no-hardcoded-color");
  } finally {
    cleanup();
  }
});

test("含 var() 的主题渐变与阴影不当成硬编码", async () => {
  const { root, cleanup } = project({
    "app/page.tsx":
      '<div className="bg-[linear-gradient(to_right,rgba(from_var(--primary)_r_g_b_/_0.25)_1px,transparent_1px)]" />\n' +
      'const node = <div style={{ background: "linear-gradient(to bottom, rgba(255,255,255,0), var(--background))" }} />;\n' +
      '<div className="shadow-[0_0_0_1px_var(--border)]" />\n',
  });
  try {
    const result = await auditProject({
      root,
      theme: THEME,
      severity: { "no-inline-color": "warn" },
    });
    assert.equal(result.findings.length, 0);
  } finally {
    cleanup();
  }
});

test("带颜色的 arbitrary shadow 仍然报", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": '<div className="shadow-[0_2px_4px_#000]" />\n',
  });
  try {
    const result = await auditProject({ root, theme: THEME });
    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].rule, "no-arbitrary-size");
  } finally {
    cleanup();
  }
});

test("品牌图标目录默认跳过", async () => {
  const { root, cleanup } = project({
    "components/icons/tailwind-css.tsx": '<span className="text-[#38bdf8]" />\n',
  });
  try {
    const result = await auditProject({ root, theme: THEME });
    assert.equal(result.findings.length, 0);
  } finally {
    cleanup();
  }
});

test("相对单位的间距不当成漂移", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": '<div className="gap-[1ch] p-[0.5em]" />\n',
  });
  try {
    const result = await auditProject({ root, theme: THEME });
    assert.equal(result.findings.length, 0);
  } finally {
    cleanup();
  }
});

test("字号任意值 v1 不报，留给 v1.1", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": '<span className="text-[10px]">微标签</span>\n',
  });
  try {
    const result = await auditProject({ root, theme: THEME });
    assert.equal(result.findings.length, 0);
  } finally {
    cleanup();
  }
});

test("语义值不当成漂移", async () => {
  const { root, cleanup } = project({
    "app/page.tsx": '<div className="rounded-[inherit] text-[currentColor]" />\n',
  });
  try {
    const result = await auditProject({ root, theme: THEME });
    assert.equal(result.findings.length, 0);
  } finally {
    cleanup();
  }
});

test("默认跳过生成的图片路由", async () => {
  const { root, cleanup } = project({
    "app/opengraph-image.tsx":
      'export default function Image() {\n  return <div style={{ background: "#0a0a0a" }} />;\n}\n',
  });
  try {
    const result = await auditProject({ root, theme: THEME });
    assert.equal(result.findings.length, 0);
  } finally {
    cleanup();
  }
});

test("JSON 输出包含稳定字段与排序", async () => {
  const { root, cleanup } = project({ "app/page.tsx": SAMPLE });
  try {
    const result = await auditProject({
      root,
      theme: THEME,
      now: new Date("2026-11-28T00:00:00Z"),
    });
    const json = JSON.parse(formatJson(result));
    assert.equal(json.schemaVersion, 1);
    assert.equal(json.tool, "ztheme-cli");
    assert.equal(json.generatedAt, "2026-11-28T00:00:00.000Z");
    assert.equal(json.theme.slug, "fake");
    assert.equal(json.theme.suggestions, true);
    assert.ok(Array.isArray(json.findings));
    assert.equal(json.summary.warnings, json.findings.length);
    const keys = json.findings.map(
      (finding: { file: string; line: number; column: number; rule: string }) =>
        finding.file + ":" + finding.line + ":" + finding.column + ":" + finding.rule
    );
    assert.deepEqual(keys, [...keys].sort());
  } finally {
    cleanup();
  }
});
