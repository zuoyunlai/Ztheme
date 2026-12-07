import assert from "node:assert/strict";
import test from "node:test";

import { defaultPresets } from "../utils/theme-presets";
import { analyzeCjk } from "../utils/cjk-check";
import { applyCjkFallbacks, withCjkStack } from "../utils/preset-fonts";

const countOf = (stack: string, name: string) =>
  stack
    .split(",")
    .map((part) =>
      part
        .trim()
        .replace(/^['"]|['"]$/g, "")
        .toLowerCase()
    )
    .filter((part) => part === name.toLowerCase()).length;

test("sans 栈：首家族不变，补上无衬线中文回退，generic 只留一个", () => {
  const stack = withCjkStack("Inter, sans-serif", "sans");
  assert.ok(stack.startsWith("Inter,"), stack);
  assert.ok(stack.includes("PingFang SC"), stack);
  assert.ok(stack.includes("Microsoft YaHei"), stack);
  assert.equal(countOf(stack, "sans-serif"), 1, stack);
});

test("serif 栈：补的是衬线中文回退，不是雅黑", () => {
  const stack = withCjkStack("Lora, serif", "serif");
  assert.ok(stack.includes("Songti SC"), stack);
  assert.ok(!stack.includes("Microsoft YaHei"), stack);
  assert.equal(countOf(stack, "serif"), 1, stack);
});

test("已含中文家族时不重复追加", () => {
  const stack = withCjkStack('Inter, "PingFang SC", sans-serif', "sans");
  assert.equal(countOf(stack, "PingFang SC"), 1, stack);
});

test("applyCjkFallbacks 不改入参", () => {
  const presets = {
    demo: {
      label: "Demo",
      styles: {
        light: { "font-sans": "Inter, sans-serif", "font-serif": "Lora, serif" },
        dark: { "font-sans": "Inter, sans-serif", "font-serif": "Lora, serif" },
      },
    },
  };
  const before = JSON.stringify(presets);
  const out = applyCjkFallbacks(presets);
  assert.equal(JSON.stringify(presets), before, "原对象必须保持不变");
  assert.ok((out.demo!.styles.light["font-sans"] as string).includes("PingFang SC"));
  assert.ok((out.demo!.styles.dark["font-serif"] as string).includes("Songti SC"));
});

test("42 套预设全部 CJK ready", () => {
  const bad: string[] = [];
  for (const [slug, preset] of Object.entries(defaultPresets)) {
    const report = analyzeCjk(preset.styles as never);
    if (!report.ok) {
      bad.push(
        slug +
          "：" +
          report.checks
            .filter((check) => !check.ok)
            .map((check) => check.detail)
            .join("；")
      );
    }
  }
  assert.deepEqual(bad, []);
});
