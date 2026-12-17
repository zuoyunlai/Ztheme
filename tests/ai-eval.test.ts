import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { fingerprint, gradeTheme, loadCases, toOklch, type Styles } from "../scripts/lib/ai-eval";

const cases = loadCases(join("data", "ai-eval-cases.json"));
const load = (id: string) =>
  JSON.parse(readFileSync(join("tests", "fixtures", "ai-themes", id + ".json"), "utf8")) as Styles;

test("已保存的模型输出样本全部通过评测", () => {
  const bad: string[] = [];
  for (const c of cases) {
    const failed = gradeTheme(load(c.id), c.expect).filter((x) => !x.ok);
    if (failed.length)
      bad.push(c.id + "：" + failed.map((x) => x.name + "(" + x.detail + ")").join("；"));
  }
  assert.equal(bad.length, 0, bad.join("\n"));
});

test("评测真的在判：色相漂移、圆角跨档、纯白底、高色度底都会被点到", () => {
  const base = load("coffee-warm") as {
    light: Record<string, string>;
    dark: Record<string, string>;
  };
  // 未改动时必须全绿，否则下面的「必须红」可能只是恒红
  assert.equal(gradeTheme(base, cases[0]!.expect).filter((x) => !x.ok).length, 0);

  const broken: Styles = JSON.parse(JSON.stringify(base));
  broken.light!.primary = "#2563eb";
  // 用 0rem：咖啡用例接受 soft|round（校准后 1.5rem 也算 round），方角才是它真不该有的
  broken.light!.radius = "0rem";
  broken.light!.background = "#ffffff";
  const failed = gradeTheme(broken, cases[0]!.expect)
    .filter((x) => !x.ok)
    .map((x) => x.name);
  // 圆角已不再是咖啡用例的断言（口味不当规格），这里只留真正的两项 + 色度子用例
  for (const name of ["primary-hue", "no-pure-surface"]) {
    assert.ok(failed.includes(name), "应命中 " + name + "，实际 " + failed.join("、"));
  }

  // 纯白底色度是 0，抓不到；换成高色度底才该命中 bg-chroma-max
  const tinted: Styles = JSON.parse(JSON.stringify(base));
  tinted.light!.background = "#c9b8ff";
  const chromaFailed = gradeTheme(tinted, cases[0]!.expect)
    .filter((x) => !x.ok)
    .map((x) => x.name);
  assert.ok(
    chromaFailed.includes("bg-chroma-max"),
    "应命中 bg-chroma-max，实际 " + chromaFailed.join("、")
  );
});

test("hex / oklch / rgb / hsl 都能解析；无法判定返回 null 而不是猜", () => {
  const a = toOklch("#8b5e34");
  const b = toOklch("oklch(0.45 0.06 40)");
  assert.ok(a && a.h > 55 && a.h < 70, JSON.stringify(a));
  assert.ok(b && Math.abs(b.h - 40) < 0.01 && Math.abs(b.c - 0.06) < 0.001);
  const rgb = toOklch("rgb(139, 94, 52)");
  assert.ok(rgb && rgb.h > 55 && rgb.h < 70, JSON.stringify(rgb));
  assert.ok(toOklch("hsl(30 40% 30%)"));
  assert.equal(toOklch("transparent"), null);
  assert.equal(toOklch("color-mix(in srgb, red, blue)"), null);
  assert.equal(toOklch("not-a-color"), null);
});

test("指纹随提示词/用例/样本变化", () => {
  const base = fingerprint(["lib/ai/prompts.ts", "data/ai-eval-cases.json"]);
  const other = fingerprint([
    "lib/ai/prompts.ts",
    "data/ai-eval-cases.json",
    "tests/fixtures/ai-themes/coffee-warm.json",
  ]);
  assert.notEqual(base, other);
  assert.equal(
    base,
    fingerprint(["data/ai-eval-cases.json", "lib/ai/prompts.ts"]),
    "文件顺序不该影响指纹"
  );
});

// Windows 检出是 CRLF、CI 是 LF。指纹不归一换行的话，同一棵树在两边算出两个值，
// 这道门禁就变成「看你在哪个系统上跑」——本地绿、CI 恒红。BOM 同理。
test("指纹与换行符、BOM 无关：同一份内容必须算出同一个值", () => {
  const dir = mkdtempSync(join(tmpdir(), "ztheme-fp-"));
  const cwd = process.cwd();
  const body = "export const a = 1;\nexport const b = 2;\n";
  try {
    writeFileSync(join(dir, "sample.ts"), body, "utf8");
    process.chdir(dir);
    const lf = fingerprint(["sample.ts"]);
    writeFileSync(join(dir, "sample.ts"), body.replace(/\n/g, "\r\n"), "utf8");
    assert.equal(fingerprint(["sample.ts"]), lf, "CRLF 不该改变指纹");
    writeFileSync(join(dir, "sample.ts"), "\uFEFF" + body, "utf8");
    assert.equal(fingerprint(["sample.ts"]), lf, "BOM 不该改变指纹");
  } finally {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  }
});
