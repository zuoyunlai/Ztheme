import assert from "node:assert/strict";
import test from "node:test";

import { extractThemeJson } from "../utils/ai/theme-json-from-text";

const styles = {
  light: {
    background: "#ffffff",
    foreground: "#111111",
    primary: "#6d28d9",
    card: "#ffffff",
    muted: "#eeeeee",
  },
  dark: {
    background: "#0a0a0a",
    foreground: "#fafafa",
    primary: "#a78bfa",
    card: "#111111",
    muted: "#222222",
  },
  radius: "0.125rem",
};

test("正文里混入的主题 JSON 被拆出来，文字保持干净", () => {
  const text = "我会生成一套几何风主题。\n\n形态：锐利收边。";
  const raw = `${text}{\"light\":${JSON.stringify(styles.light)},\"dark\":${JSON.stringify(styles.dark)},"radius":"0.125rem"}`;

  const result = extractThemeJson(raw);
  assert.equal(result.text, text);
  assert.deepEqual(result.themeStyles, styles);
});

test("JSON 带 ```json 围栏时也能识别并清理围栏", () => {
  const raw = `完成：\n\`\`\`json\n${JSON.stringify(styles)}\n\`\`\``;
  const result = extractThemeJson(raw);
  assert.equal(result.text, "完成：");
  assert.deepEqual(result.themeStyles, styles);
});

test("流式过程中的半截 JSON 先藏起来，不出卡片", () => {
  const raw = '说明文字。{"light":{"background":"#fff","foreground":"#000"';
  const result = extractThemeJson(raw);
  assert.equal(result.text, "说明文字。");
  assert.equal(result.themeStyles, null);
});

test("没有 JSON 时原样返回", () => {
  const raw = "纯文字回复，没有结构化内容。";
  const result = extractThemeJson(raw);
  assert.equal(result.text, raw);
  assert.equal(result.themeStyles, null);
});

test("形状不像主题（缺 dark 或核心令牌）时不冒充卡片", () => {
  const raw =
    '前缀。{"light":{"background":"#fff","foreground":"#000","primary":"#000","card":"#fff","muted":"#eee"},"radius":"0"}';
  const result = extractThemeJson(raw);
  assert.equal(result.text, "前缀。");
  assert.equal(result.themeStyles, null);
});
