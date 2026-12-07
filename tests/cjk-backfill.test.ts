import assert from "node:assert/strict";
import test from "node:test";

import { planCjkBackfill } from "../scripts/lib/cjk-backfill";

const styles = (sans: string, serif: string) => ({
  light: { "font-sans": sans, "font-serif": serif },
  dark: { "font-sans": sans, "font-serif": serif },
});

test("纯拉丁栈补上中文回退，首家族不变", () => {
  const plan = planCjkBackfill(
    styles("Inter, ui-sans-serif, sans-serif", "Georgia, ui-serif, serif")
  );
  assert.equal(plan.changed, true);
  assert.ok(plan.styles.light["font-sans"].includes("PingFang SC"));
  assert.ok(plan.styles.light["font-serif"].includes("Songti SC"));
  assert.ok(plan.styles.light["font-sans"].startsWith("Inter,"));
  assert.deepEqual(plan.skipped, []);
});

test("已经带中文回退的主题不改", () => {
  const input = styles(
    'Inter, "PingFang SC", "Microsoft YaHei", sans-serif',
    'Lora, "Songti SC", SimSun, serif'
  );
  const plan = planCjkBackfill(input);
  assert.equal(plan.changed, false);
  assert.deepEqual(plan.skipped, []);
});

test("含日文字体的栈不自动改（会变成假绿）", () => {
  const input = styles(
    "'Zen Kaku Gothic New', 'Hiragino Sans', 'Yu Gothic', sans-serif",
    "'Noto Serif JP', 'Shippori Mincho', Georgia, serif"
  );
  const plan = planCjkBackfill(input);
  assert.equal(plan.changed, false);
  assert.equal(plan.skipped.length, 1);
  assert.ok(plan.skipped[0]!.includes("日文"));
});

test("缺字体令牌的主题不自动改，记为人工处理", () => {
  const input = { light: {}, dark: {} };
  const plan = planCjkBackfill(input);
  assert.equal(plan.changed, false);
  assert.ok(plan.skipped.some((reason) => reason.includes("缺 font-sans")));
});

test("深色模式已带中文链、浅色仍是纯拉丁栈时照改（Hiragino Sans GB 是中文回退，不是日文字体）", () => {
  const input = {
    light: {
      "font-sans": "Open Sans, sans-serif",
      "font-serif": "Georgia, serif",
    },
    dark: {
      "font-sans": 'ui-sans-serif, "PingFang SC", "Hiragino Sans GB", sans-serif',
      "font-serif": '"Songti SC", serif',
    },
  };
  const plan = planCjkBackfill(input);
  assert.equal(plan.changed, true);
  assert.ok(plan.styles.light["font-sans"].includes("PingFang SC"));
  assert.ok(plan.styles.light["font-serif"].includes("Songti SC"));
  assert.deepEqual(plan.skipped, []);
});

test("只改字体令牌，其他令牌原样保留", () => {
  const input = {
    light: { primary: "#123456", "font-sans": "Inter, sans-serif", radius: "0.5rem" },
    dark: { primary: "#654321", "font-sans": "Inter, sans-serif", radius: "0.5rem" },
  };
  const plan = planCjkBackfill(input);
  assert.equal(plan.styles.light.primary, "#123456");
  assert.equal(plan.styles.dark.radius, "0.5rem");
  assert.equal((plan.styles.light as Record<string, unknown>)["font-serif"], undefined);
});
