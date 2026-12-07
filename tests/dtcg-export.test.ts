import assert from "node:assert/strict";
import test from "node:test";

import { defaultThemeState } from "../config/theme";
import { themeToDtcg } from "../utils/dtcg-export";

/** DTCG 允许的令牌类型里，本导出实际会用到的集合。 */
const ALLOWED_TYPES = new Set(["color", "dimension", "fontFamily"]);

function collectTokenNodes(
  node: unknown,
  path = ""
): Array<{ path: string; node: Record<string, unknown> }> {
  if (!node || typeof node !== "object") return [];
  const record = node as Record<string, unknown>;
  if ("$value" in record) return [{ path, node: record }];

  return Object.entries(record).flatMap(([key, value]) => {
    // $extensions 是元数据，不是令牌，不参与 $type 校验
    if (key.startsWith("$")) return [];
    return collectTokenNodes(value, path ? `${path}.${key}` : key);
  });
}

test("紧凑输入产出结构稳定的 DTCG 文档", () => {
  const dtcg = themeToDtcg({
    name: "测试主题",
    light: {
      background: "#ffffff",
      primary: "oklch(0.5 0.2 250)",
      "font-sans": '"Inter", sans-serif',
      radius: "0.5rem",
    },
    dark: {
      background: "#000000",
      primary: "oklch(0.6 0.2 250)",
      "font-mono": "monospace",
      radius: "0.75rem",
    },
    brands: {
      acme: {
        light: { primary: "#ff0000" },
        dark: { primary: "#00ff00" },
      },
    },
  });

  assert.deepEqual(dtcg, {
    $description:
      "Ztheme 导出的 DTCG 令牌。颜色按 light/dark（以及 brand）显式分组；此文档不是完整设计系统，只包含主题里真实存在的令牌。",
    $extensions: { "com.ztheme.theme": { name: "测试主题" } },
    color: {
      light: {
        background: { $type: "color", $value: "#ffffff" },
        primary: { $type: "color", $value: "oklch(0.5 0.2 250)" },
      },
      dark: {
        background: { $type: "color", $value: "#000000" },
        primary: { $type: "color", $value: "oklch(0.6 0.2 250)" },
      },
      brand: {
        acme: {
          light: { primary: { $type: "color", $value: "#ff0000" } },
          dark: { primary: { $type: "color", $value: "#00ff00" } },
        },
      },
    },
    // 顶层 radius/fontFamily 代表默认模式：light 优先，dark 只补缺，不再覆盖
    radius: { $type: "dimension", $value: "0.5rem" },
    fontFamily: {
      sans: { $type: "fontFamily", $value: ["Inter", "sans-serif"] },
      mono: { $type: "fontFamily", $value: ["monospace"] },
    },
  });
});

test("所有令牌都有合法的 $type，且不出现自造类型", () => {
  const dtcg = themeToDtcg({
    name: "合规检查",
    light: defaultThemeState.styles.light,
    dark: defaultThemeState.styles.dark,
  });

  const tokens = collectTokenNodes(dtcg);
  assert.ok(tokens.length > 0);

  for (const { path, node } of tokens) {
    assert.equal(typeof node.$type, "string", `${path} 缺少 $type`);
    assert.ok(
      ALLOWED_TYPES.has(node.$type as string),
      `${path} 使用了非法 $type: ${String(node.$type)}`
    );
    assert.notEqual(node.$type, "string", `${path} 不应使用 DTCG 不存在的 string 类型`);
  }

  // 主题名属于元数据，不能再伪装成令牌
  assert.equal("name" in dtcg, false);
});

test("真实主题的每个颜色键都出现在对应 light/dark 分组", () => {
  const { light, dark } = defaultThemeState.styles;
  const dtcg = themeToDtcg({ name: "真实主题", light, dark });

  const color = dtcg.color as Record<string, Record<string, unknown>>;

  for (const key of Object.keys(light)) {
    const value = (light as Record<string, string>)[key];
    if (!value || !/^(#[0-9a-f]{3,8}|oklch\(|rgba?\(|hsla?\(|oklab\(|lab\(|color\()/i.test(value)) continue;
    assert.deepEqual(color.light![key], { $type: "color", $value: value });
  }

  for (const key of Object.keys(dark)) {
    const value = (dark as Record<string, string>)[key];
    if (!value || !/^(#[0-9a-f]{3,8}|oklch\(|rgba?\(|hsla?\(|oklab\(|lab\(|color\()/i.test(value)) continue;
    assert.deepEqual(color.dark![key], { $type: "color", $value: value });
  }
});

test("严格模式输出颜色对象与 {value,unit} 尺寸，并列出未导出的令牌", () => {
  const dtcg = themeToDtcg(
    {
      name: "严格",
      light: {
        background: "#ffffff",
        primary: "oklch(0.5 0.2 250)",
        "primary-foreground": "rgba(0, 0, 0, 0.5)",
        "font-sans": '"Inter", sans-serif',
        radius: "0.5rem",
        "shadow-sm": "0 1px 2px rgb(0 0 0 / 0.1)",
        "tracking-normal": "0em",
      },
      dark: { background: "#000000", radius: "8px" },
    },
    { strict: true }
  );

  const color = dtcg.color as Record<
    string,
    Record<string, { $type: string; $value: unknown }>
  >;
  assert.deepEqual(color.light!.background!.$value, {
    colorSpace: "srgb",
    components: [1, 1, 1],
  });
  assert.deepEqual(color.light!.primary!.$value, {
    colorSpace: "oklch",
    components: [0.5, 0.2, 250],
  });
  assert.deepEqual(color.light!["primary-foreground"]!.$value, {
    colorSpace: "srgb",
    components: [0, 0, 0],
    alpha: 0.5,
  });

  // light 优先：dark 的 8px 只补缺，不覆盖
  assert.deepEqual(dtcg.radius, { $type: "dimension", $value: { value: 0.5, unit: "rem" } });

  const extensions = dtcg.$extensions as Record<string, unknown>;
  assert.deepEqual(extensions["com.ztheme.unsupported"], [
    "light:shadow-sm",
    "light:tracking-normal",
  ]);
});

test("默认（非严格）模式不受严格模式影响，仍输出原始 CSS 字符串", () => {
  const dtcg = themeToDtcg({
    name: "默认",
    light: { primary: "oklch(0.5 0.2 250)", radius: "0.5rem", "shadow-sm": "0 1px 2px" },
    dark: {},
  });
  assert.deepEqual((dtcg.color as Record<string, Record<string, unknown>>).light!.primary, {
    $type: "color",
    $value: "oklch(0.5 0.2 250)",
  });
  assert.deepEqual(dtcg.radius, { $type: "dimension", $value: "0.5rem" });
  assert.equal("com.ztheme.unsupported" in (dtcg.$extensions as object), false);
});
