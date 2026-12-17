import assert from "node:assert/strict";
import test from "node:test";

import { defaultDarkThemeStyles, defaultLightThemeStyles } from "@/config/theme";
import type { ThemeEditorState } from "@/types/editor";
import { themeToDtcg } from "@/utils/dtcg-export";
import {
  EXPORT_FORMATS,
  exportFormatById,
  renderExport,
  visibleExportFormats,
  type ExportRequest,
} from "@/utils/export/formats";
import { themeToAndroidColors, themeToIosColors } from "@/utils/platform-export";
import { generateV0GlobalsCss } from "@/utils/registry/v0";
import { generateThemeRegistryItemFromStyles } from "@/utils/registry/themes";
import { COLOR_TOKEN_KEYS } from "@/utils/token-kinds";
import {
  generateLayoutCode,
  generateTailwindConfigCode,
  generateThemeCode,
} from "@/utils/theme-style-generator";

const state: ThemeEditorState = {
  preset: "modern-minimal",
  styles: { light: defaultLightThemeStyles, dark: defaultDarkThemeStyles },
  currentMode: "light",
};

const request = (overrides: Partial<ExportRequest> = {}): ExportRequest => ({
  state,
  name: "modern-minimal",
  colorFormat: "hsl",
  tailwindVersion: "3",
  ...overrides,
});

test("注册表里的 7 个既有格式输出与直调生成器逐字节相等", () => {
  const req = request();
  const platform = {
    name: req.name,
    light: req.state.styles.light,
    dark: req.state.styles.dark,
  };

  const expected: Record<string, string> = {
    "index.css": generateThemeCode(req.state, req.colorFormat, req.tailwindVersion),
    "tailwind.config.ts": generateTailwindConfigCode(req.state, req.colorFormat, req.tailwindVersion),
    "layout.tsx": generateLayoutCode(req.state),
    "tokens.json": JSON.stringify(
      themeToDtcg({
        name: req.name,
        light: req.state.styles.light,
        dark: req.state.styles.dark,
        brands: req.state.styles.brands,
      }),
      null,
      2
    ),
    ios: themeToIosColors(platform),
    android: themeToAndroidColors(platform, "light"),
    "android-night": themeToAndroidColors(platform, "dark"),
  };

  for (const [id, text] of Object.entries(expected)) {
    assert.equal(renderExport(id, req), text, id + " 输出发生变化");
  }
});

test("所有导出目标覆盖 COLOR_TOKEN_KEYS 的全部颜色令牌", () => {
  const css = generateThemeCode(state, "hsl", "4");
  const v3 = generateTailwindConfigCode(state, "hsl", "3");
  const v0 = generateV0GlobalsCss(state.styles);
  const registry = generateThemeRegistryItemFromStyles("modern-minimal", state.styles) as {
    cssVars: { light: Record<string, unknown>; dark: Record<string, unknown> };
  };

  for (const key of COLOR_TOKEN_KEYS) {
    assert.ok(css.includes(`--${key}:`), `index.css 缺 ${key}`);
    assert.ok(v3.includes(`--${key}`), `tailwind.config.ts 缺 ${key}`);
    assert.ok(v0.includes(`--${key}:`), `v0 globals.css 缺 ${key}`);
    assert.ok(registry.cssVars.light[key], `registry light 缺 ${key}`);
    assert.ok(registry.cssVars.dark[key], `registry dark 缺 ${key}`);
  }
});

test("v4 隐藏 tailwind.config.ts，其余 7 个仍可见；v3 全 8 个可见", () => {
  const v3 = visibleExportFormats(request({ tailwindVersion: "3" })).map((f) => f.id);
  const v4 = visibleExportFormats(request({ tailwindVersion: "4" })).map((f) => f.id);

  assert.equal(v3.length, EXPORT_FORMATS.length);
  assert.ok(v3.includes("tailwind.config.ts"));
  assert.equal(v4.length, EXPORT_FORMATS.length - 1);
  assert.ok(!v4.includes("tailwind.config.ts"));
  assert.equal(new Set(v3).size, v3.length, "格式 id 必须唯一");
});

test("不可用的格式被渲染请求回落到第一个可见格式，而不是空白", () => {
  const v4 = request({ tailwindVersion: "4" });
  const fallback = renderExport("tailwind.config.ts", v4);

  assert.equal(fallback, renderExport(visibleExportFormats(v4)[0]!.id, v4));
});

test("扁平令牌是机器可读的拍平表：下划线键 + 颜色投影 + 派生元数据", () => {
  const text = renderExport("tokens.flat.json", request());
  const flat = JSON.parse(text) as {
    name: string;
    slug: string;
    dark_theme: boolean;
    light: Record<string, string>;
    dark: Record<string, string>;
  };

  assert.equal(flat.name, "modern-minimal");
  assert.equal(flat.slug, "modern-minimal");
  assert.equal(typeof flat.dark_theme, "boolean");
  assert.equal("primary_foreground" in flat.light, true);
  assert.match(flat.light.primary_hex!, /^#[0-9a-f]{6}$/);
  assert.equal(flat.light.radius_rem, defaultLightThemeStyles.radius);
  assert.equal("font_sans" in flat.light, true);
  // 扁平表里不应再出现连字符键：模板/脚本只认下划线
  assert.equal(Object.keys(flat.light).some((key) => key.includes("-")), false);
});

test("注册表按 id 可查，未知 id 返回 undefined", () => {
  assert.equal(exportFormatById("tokens.flat.json")?.language, "json");
  assert.equal(exportFormatById("nope"), undefined);
});

test("Registry JSON 与站点端点 /r/themes/<slug> 同源同构", () => {
  const req = request({});
  const parsed = JSON.parse(renderExport("registry.json", req));

  // 很多应用「粘贴主题 JSON」认的就是 shadcn registry 条目
  assert.equal(parsed.type, "registry:style");
  assert.ok(parsed.cssVars, "必须带 cssVars");
  assert.ok(Object.keys(parsed.cssVars.light).length > 40, "亮色令牌不应为空");
  assert.ok(Object.keys(parsed.cssVars.dark).length > 40, "暗色令牌不应为空");
  assert.equal(typeof parsed.cssVars.theme.radius, "string");

  // 与端点用的是同一个生成函数：面板复制到的就是站点会给的那一份
  const direct = generateThemeRegistryItemFromStyles(req.name, req.state.styles);
  assert.deepEqual(parsed, JSON.parse(JSON.stringify(direct)));
});

test("兼容形态只给 cssVars.light/dark，键带 -- 前缀，不带扩展项", () => {
  const req = request({});
  const parsed = JSON.parse(renderExport("cssvars.json", req));

  // 有些应用只吃这一层：{"cssVars": {"light": {"--primary": ...}}}
  assert.deepEqual(Object.keys(parsed), ["cssVars"]);
  assert.deepEqual(Object.keys(parsed.cssVars).sort(), ["dark", "light"]);
  for (const mode of ["light", "dark"] as const) {
    const keys = Object.keys(parsed.cssVars[mode]);
    assert.ok(keys.includes("--primary"), mode + " 缺 --primary");
    assert.ok(keys.every((k) => k.startsWith("--")), mode + " 有没前缀的键");
    assert.ok(!keys.some((k) => /shadow|tracking|spacing|font/.test(k)), mode + " 不应带扩展项");
  }
  assert.match(parsed.cssVars.light["--primary"], /^(oklch|hsl|#)/);
});
