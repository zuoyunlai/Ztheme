import assert from "node:assert/strict";
import test from "node:test";

import { POST } from "../app/r/check/route";
import { verifyTheme } from "../utils/theme-verified";
import { defaultPresets } from "../utils/theme-presets";

function check(body: unknown) {
  return POST(
    new Request("http://localhost/r/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

/**
 * 跨端一致性契约：CLI 走 /r/check，审计页/徽章走 verifyTheme。
 * 同一份 styles 在两条路径上的对比度与 CJK 结论必须相同，否则又会分叉。
 */
test("预设主题：/r/check 与 verifyTheme 的对比度、CJK 结论一致", async () => {
  for (const slug of ["modern-minimal", "bold-tech", "vintage-paper"]) {
    const styles = defaultPresets[slug].styles;
    const verified = verifyTheme(slug, slug, styles as never);
    const res = await check({ light: styles.light, dark: styles.dark });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.fails, verified.contrast.fails, slug + " fails 分叉");
    assert.deepEqual(body.unknown, verified.contrast.unknown, slug + " unknown 分叉");
    assert.equal(body.cjk.ok, verified.cjk.ok, slug + " cjk 分叉");
  }
});

test("失败与无法判定的 fixture 也一致", async () => {
  const light = {
    background: "#ffffff",
    foreground: "#777777",
    primary: "#cccccc",
    "primary-foreground": "#dddddd",
    "font-sans": 'Inter, "PingFang SC", sans-serif',
    "font-serif": 'Lora, "Songti SC", serif',
  };
  const dark = {
    background: "#000000",
    foreground: "#eeeeee",
    primary: "color-mix(in oklab, red 50%, blue)",
    "primary-foreground": "#ffffff",
    "font-sans": 'Inter, "PingFang SC", sans-serif',
    "font-serif": 'Lora, "Songti SC", serif',
  };
  const verified = verifyTheme("modern-minimal", "x", { light, dark } as never);
  const res = await check({ light, dark });
  const body = await res.json();
  assert.deepEqual(body.fails, verified.contrast.fails);
  assert.deepEqual(body.unknown, verified.contrast.unknown);
  assert.ok(body.fails.length > 0 || body.unknown.length > 0, "fixture 应真的触发问题");
});
