import assert from "node:assert/strict";
import test from "node:test";

import { deltaE, parseColor } from "../cli/color.mjs";

test("同一种颜色的 hex / rgb / hsl / oklch 写法 OKLab 距离接近 0", () => {
  const variants = [
    "#3b82f6",
    "rgb(59 130 246)",
    "rgb(59, 130, 246)",
    "hsl(217 91% 60%)",
    "oklch(0.623 0.188 259.815)",
  ];
  const parsed = variants.map((value) => parseColor(value));
  for (const [index, color] of parsed.entries()) {
    assert.ok(color, variants[index] + " 应该能解析");
  }
  for (let index = 1; index < parsed.length; index++) {
    const distance = deltaE(parsed[0]!, parsed[index]!);
    assert.ok(
      distance < 1.5,
      variants[0] + " 与 " + variants[index] + " 的 ΔE 应接近 0，实际 " + distance.toFixed(2)
    );
  }
});

test("支持 3/8 位 hex、百分比 oklch 与命名色", () => {
  const white = parseColor("#fff");
  assert.ok(white);
  assert.equal(deltaE(white, parseColor("rgb(255 255 255)")!), 0);
  assert.equal(deltaE(white, parseColor("white")!), 0);

  const short = parseColor("#3b8");
  const full = parseColor("#33bb88");
  assert.ok(short && full);
  assert.ok(deltaE(short, full) < 0.01);

  const opaque = parseColor("#3b82f6ff");
  assert.ok(opaque, "不透明 8 位 hex 应能解析");
  assert.ok(deltaE(opaque, parseColor("#3b82f6")!) < 0.01, "alpha=ff 不改变颜色");

  assert.equal(parseColor("#3b82f6cc"), null, "半透明 hex 无法判定");

  const percent = parseColor("oklch(62.3% 0.214 259.8)");
  assert.ok(percent);
  assert.ok(deltaE(percent, parseColor("oklch(0.623 0.214 259.8)")!) < 0.01);
});

test("无法判定的写法返回 null，不静默当成黑色", () => {
  for (const value of [
    "transparent",
    "color-mix(in oklch, red 50%, blue)",
    "not-a-color",
    "",
    "hsl(0 0% 100% / 0.5)", // 半透明：没有底色时不参与判定
    "rgb(0 0 0 / 50%)",
  ]) {
    assert.equal(parseColor(value), null, value + " 应返回 null");
  }
});

test("ΔE 能区分相近与不相近的颜色", () => {
  const red = parseColor("#ff0000")!;
  const blue = parseColor("#0000ff")!;
  const salmon = parseColor("#ff7f7f")!;
  assert.ok(red && blue && salmon);
  assert.ok(deltaE(red, blue) > 20);
  assert.ok(deltaE(red, salmon) < deltaE(red, blue));
  assert.equal(deltaE(red, parseColor("#ff0000")!), 0);
});
