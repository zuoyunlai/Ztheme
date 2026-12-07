import assert from "node:assert/strict";
import test from "node:test";

import { ThemeStyles } from "@/types/theme";
import { wcagRatio } from "@/utils/contrast-apca";
import { applyContrastPolicy, parseContrastPolicy } from "@/utils/contrast-policy";
import { CONTRAST_TEXT_MIN } from "@/utils/preset-rules";

/** 只填配对里用到的令牌；其余 token 缺失不影响本判定。 */
const stylesWith = (light: Record<string, string>, dark: Record<string, string> = {}) =>
  ({
    light,
    dark: { ...light, ...dark },
  }) as unknown as ThemeStyles;

const failing = () =>
  stylesWith(
    {
      background: "#ffffff",
      foreground: "#f7f7f7",
      // 已经达标的配对：不应被 clamp 触碰
      card: "#ffffff",
      "card-foreground": "#1a1a1a",
    },
    {
      // 暗色模式本身已达标，便于把断言聚焦在浅色那一对
      background: "#000000",
      foreground: "#f7f7f7",
      card: "#000000",
      "card-foreground": "#f7f7f7",
    }
  );

test("默认 preserve：原样返回入参、零改动（保证默认响应字节不变）", () => {
  const styles = failing();
  const result = applyContrastPolicy(styles, "preserve");

  assert.equal(result.policy, "preserve");
  assert.equal(result.styles, styles, "preserve 必须返回同一个引用，不能克隆");
  assert.deepEqual(result.adjustments, []);
});

test("未传策略时也是 preserve——不替作者改色是默认行为", () => {
  const styles = failing();
  assert.equal(applyContrastPolicy(styles).adjustments.length, 0);
  assert.equal(parseContrastPolicy(null), "preserve");
  assert.equal(parseContrastPolicy("CLAMP"), "preserve", "只认精确的 clamp，拼错不静默改色");
  assert.equal(parseContrastPolicy("clamp"), "clamp");
});

test("clamp 把不达标的前景推到达标，并留下可审计的改前/改后", () => {
  const styles = failing();
  const result = applyContrastPolicy(styles, "clamp");

  const [adjustment] = result.adjustments;
  assert.ok(adjustment, "应产生一条调整记录");
  assert.equal(adjustment.mode, "light");
  assert.equal(adjustment.background, "background");
  assert.equal(adjustment.foreground, "foreground");
  assert.equal(adjustment.before, "#f7f7f7");
  assert.ok(adjustment.after !== adjustment.before);
  assert.ok(adjustment.ratioBefore < CONTRAST_TEXT_MIN);
  assert.ok(adjustment.ratioAfter >= CONTRAST_TEXT_MIN, "钳制后必须真的达标");
  assert.ok(wcagRatio(adjustment.after, "#ffffff")! >= CONTRAST_TEXT_MIN);

  // 入参未被修改（导出链路多处共享同一份 styles）
  assert.equal(styles.light.foreground, "#f7f7f7");
  assert.equal(result.styles.light.foreground, adjustment.after);
});

test("已达标的配对不被触碰：只改真正不达标的那一对", () => {
  const result = applyContrastPolicy(failing(), "clamp");

  assert.equal(result.adjustments.length, 1);
  assert.equal(result.styles.light["card-foreground"], "#1a1a1a");
});

test("全部达标时 clamp 也不改任何值", () => {
  const styles = stylesWith({
    background: "#ffffff",
    foreground: "#111111",
    card: "#ffffff",
    "card-foreground": "#111111",
  });
  const result = applyContrastPolicy(styles, "clamp");

  assert.deepEqual(result.adjustments, []);
  assert.equal(result.styles, styles);
});

test("无法解析的颜色被跳过，不产生假调整", () => {
  const result = applyContrastPolicy(
    stylesWith({ background: "transparent", foreground: "not-a-color" }),
    "clamp"
  );

  assert.deepEqual(result.adjustments, []);
});

test("同一前景参与多对时按最严结果收敛，最终值必须全部达标", () => {
  // muted-foreground 同时压在 muted/background/card/popover 四块底色上
  const styles = stylesWith({
    background: "#ffffff",
    muted: "#e0e0e0",
    card: "#fafafa",
    popover: "#f0f0f0",
    "muted-foreground": "#999999",
  });
  const result = applyContrastPolicy(styles, "clamp");
  const final = result.styles.light["muted-foreground"];
  assert.ok(final);

  const pairs: Array<[string, number]> = [
    ["muted", 4.5],
    ["background", 4.5],
    ["card", 4.5],
    ["popover", 4.5],
  ];
  for (const [background, min] of pairs) {
    const ratio = wcagRatio(final, result.styles.light[background as keyof typeof result.styles.light]);
    assert.ok(ratio !== null && ratio >= min, `${background} 仍未达标：${ratio}`);
  }

  const records = result.adjustments.filter((item) => item.foreground === "muted-foreground");
  assert.ok(records.length >= 4);
  for (const item of records) {
    assert.equal(item.after, final, "所有记录必须指向同一个最终值");
    assert.ok(item.ratioAfter >= item.min);
  }
});
