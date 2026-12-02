import assert from "node:assert/strict";
import test from "node:test";

import { analyzeCjk, analyzeCjkForProject } from "../utils/cjk-check";

const styles = (sans: string | null, serif: string | null = 'Lora, "Songti SC", serif') => {
  const light: Record<string, unknown> = {};
  if (sans !== null) light["font-sans"] = sans;
  if (serif !== null) light["font-serif"] = serif;
  return { light };
};

test("纯拉丁字体栈不通过", () => {
  const report = analyzeCjk(styles("Inter, sans-serif"));
  assert.equal(report.ok, false);
  const sans = report.checks.find((check) => check.name === "cjk-sans");
  assert.ok(sans && !sans.ok, JSON.stringify(report.checks));
});

test("带对应类别中文回退的字体栈通过", () => {
  const report = analyzeCjk(
    styles('Inter, "PingFang SC", "Microsoft YaHei", sans-serif', 'Lora, "Songti SC", serif')
  );
  assert.equal(report.ok, true, JSON.stringify(report.checks));
});

test("serif 栈配 sans 中文回退不算通过（风格不匹配）", () => {
  const report = analyzeCjk(
    styles('Inter, "PingFang SC", sans-serif', 'Lora, "PingFang SC", serif')
  );
  assert.equal(report.ok, false);
  const serif = report.checks.find((check) => check.name === "cjk-serif");
  assert.ok(serif && !serif.ok, JSON.stringify(report.checks));
});

test("全衬线主题：font-sans 槽位放衬线栈，只要回退是衬线中文就算就绪", () => {
  const serifStack = "'Cormorant Garamond', 'Noto Serif SC', Georgia, serif";
  const report = analyzeCjk(styles(serifStack, serifStack));
  assert.equal(report.ok, true, JSON.stringify(report.checks));
});

test("缺 font-sans 不通过，不静默放过", () => {
  const report = analyzeCjk(styles(null, 'Lora, "Songti SC", serif'));
  assert.equal(report.ok, false);
  const sans = report.checks.find((check) => check.name === "cjk-sans");
  assert.ok(sans && !sans.ok);
});

test("家族名带引号或不带引号都认", () => {
  const quoted = analyzeCjk(styles('Inter, "PingFang SC", sans-serif', 'Lora, "Songti SC", serif'));
  const bare = analyzeCjk(styles("Inter, PingFang SC, sans-serif", "Lora, Songti SC, serif"));
  assert.equal(quoted.ok, true);
  assert.equal(bare.ok, true);
});

test("已知的中文 webfont 也算回退（Noto Sans SC）", () => {
  const report = analyzeCjk(styles("Noto Sans SC, sans-serif", "Noto Serif SC, serif"));
  assert.equal(report.ok, true, JSON.stringify(report.checks));
});

test("项目侧 CJK：没声明字体令牌时不判，不制造假失败", () => {
  const report = analyzeCjkForProject({ light: { background: "#fff" }, dark: {} });
  assert.equal(report.declared, false);
  assert.equal(report.ok, true);
  assert.deepEqual(report.checks, []);
});

test("项目侧 CJK：只声明 font-sans 时只判 sans，serif 未声明不拖后腿", () => {
  const missing = analyzeCjkForProject({ light: { "font-sans": "Inter, sans-serif" }, dark: {} });
  assert.equal(missing.declared, true);
  assert.equal(missing.ok, false);
  assert.deepEqual(
    missing.checks.map((check) => check.name),
    ["cjk-sans"]
  );

  const ready = analyzeCjkForProject({
    light: { "font-sans": 'Inter, "PingFang SC", sans-serif' },
    dark: {},
  });
  assert.equal(ready.ok, true);
  assert.equal(ready.checks.length, 1);
});

test("项目侧 CJK：两项都声明时与主题层判定一致", () => {
  const both = analyzeCjkForProject(styles("Inter, sans-serif", "Georgia, serif"));
  assert.equal(both.declared, true);
  assert.equal(both.ok, false);
  assert.equal(both.checks.length, 2);
});

test("dark 覆盖成无中文回退的栈时不通过（不能只看 light）", () => {
  const report = analyzeCjk({
    light: {
      "font-sans": 'Inter, "PingFang SC", sans-serif',
      "font-serif": 'Lora, "Songti SC", serif',
    },
    dark: { "font-sans": "Inter, sans-serif" },
  });
  assert.equal(report.ok, false);
  const sans = report.checks.find((check) => check.name === "cjk-sans");
  assert.ok(sans && !sans.ok);
  assert.ok(sans.detail.includes("dark"), sans.detail);
});

test("light/dark 各自带中文回退时通过", () => {
  const report = analyzeCjk({
    light: {
      "font-sans": 'Inter, "PingFang SC", sans-serif',
      "font-serif": 'Lora, "Songti SC", serif',
    },
    dark: {
      "font-sans": 'Inter, "Noto Sans SC", sans-serif',
      "font-serif": 'Lora, "Songti SC", serif',
    },
  });
  assert.equal(report.ok, true, JSON.stringify(report.checks));
});
