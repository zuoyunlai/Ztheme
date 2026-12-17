import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { SCENES } from "../components/examples/scenes.generated";
import {
  checkScenes,
  collectSceneFiles,
  evaluateScene,
  globToRegExp,
  parseScenesConfig,
  type SceneConfig,
} from "../utils/scenes";

const scene: SceneConfig = {
  id: "demo",
  label: "演示",
  entry: "a/index.tsx",
  include: ["a/**/*.tsx"],
  intent: "测试夹具",
  tokens: ["primary"],
  cjkMin: 0,
};

const files = (content: string) => [{ path: "a/index.tsx", content }];

test("真实仓库的 6 个场景全部通过", () => {
  const report = checkScenes();
  assert.equal(report.summary.total, 6);
  assert.equal(
    report.summary.errors,
    0,
    JSON.stringify(
      report.scenes.filter((s) => !s.ok),
      null,
      2
    )
  );
});

test("include 模式里的 ? 只匹配单个字符，不当成正则量词", () => {
  const re = globToRegExp("components/examples/?.tsx");
  assert.equal(re.test("components/examples/a.tsx"), true);
  assert.equal(re.test("components/examples/ab.tsx"), false);
  assert.equal(re.test("components/examples/a/b.tsx"), false);
});

test("include 根 glob 不会漏掉根目录文件", () => {
  const root = mkdtempSync(join(tmpdir(), "ztheme-scenes-"));
  try {
    mkdirSync(join(root, "nested"), { recursive: true });
    writeFileSync(join(root, "root.tsx"), "export {};\n", "utf8");
    writeFileSync(join(root, "nested", "child.tsx"), "export {};\n", "utf8");

    assert.deepEqual(
      collectSceneFiles(root, ["*.tsx"]).map((file) => file.path),
      ["root.tsx"]
    );
    assert.deepEqual(
      collectSceneFiles(root, ["**/*.tsx"]).map((file) => file.path),
      ["nested/child.tsx", "root.tsx"]
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("schema 拒绝非法 id、重复 id、空 tokens 与越界 weight", () => {
  const config = (overrides: Record<string, unknown>) => ({
    version: 1,
    scenes: [{ ...scene, ...overrides }],
  });
  assert.throws(() => parseScenesConfig(config({ id: "Demo" })), /id 必须匹配/);
  assert.throws(() => parseScenesConfig(config({ tokens: [] })), /tokens 至少要有 1 个/);
  assert.throws(() => parseScenesConfig(config({ weight: 9 })), /weight 必须是 1–5/);
  assert.throws(() => parseScenesConfig({ version: 1, scenes: [scene, scene] }), /id 重复/);
});

test("distribution 只接受 registry:block 并保留返回值", () => {
  const parsed = parseScenesConfig({
    version: 1,
    scenes: [{ ...scene, distribution: "registry:block" }],
  });
  assert.equal(parsed.config.scenes[0]!.distribution, "registry:block");
  assert.throws(
    () =>
      parseScenesConfig({
        version: 1,
        scenes: [{ ...scene, distribution: "registry:item" }],
      }),
    /distribution 只能是 registry:block/
  );
});

test("token 词边界：bg-primary 命中，text-muted-foreground 不命中 foreground", () => {
  assert.equal(evaluateScene(scene, files('<div className="bg-primary" />')).errors.length, 0);

  const muted = evaluateScene(
    { ...scene, tokens: ["foreground"] },
    files('<p className="text-muted-foreground" />')
  );
  assert.ok(muted.errors.some((e) => e.includes("S3 缺少 token 覆盖：foreground")));

  const variable = evaluateScene(scene, files("--primary: 220 90% 50%;"));
  assert.equal(variable.errors.length, 0);

  const partial = evaluateScene(
    { ...scene, tokens: ["muted-foreground"] },
    files('<p className="text-muted" />')
  );
  assert.ok(partial.errors.some((e) => e.includes("S3 缺少 token 覆盖：muted-foreground")));
});

test("S1 / S2 拦截硬编码与任意色值", () => {
  const result = evaluateScene(
    scene,
    files('<div className="bg-[#ff0000]" />\n<span style={{ color: "#fff" }} />')
  );
  assert.ok(result.errors.some((e) => e.startsWith("S1 ") && e.includes("#fff")));
  assert.ok(result.errors.some((e) => e.startsWith("S2 ") && e.includes("bg-[#ff0000]")));
});

test("S4 需要真的 import 组件", () => {
  const missing = evaluateScene({ ...scene, components: ["Button"] }, files("<div />"));
  assert.ok(missing.errors.some((e) => e.includes("S4 缺少组件 import：Button")));

  const present = evaluateScene(
    { ...scene, components: ["Button"] },
    files('import { Button } from "@/components/ui/button";\n<Button className="bg-primary" />')
  );
  assert.equal(present.errors.length, 0);
});

test("S5 按字符数校验 CJK 下限", () => {
  const result = evaluateScene({ ...scene, cjkMin: 3 }, files("中文"));
  assert.ok(result.errors.some((e) => e.includes("S5 CJK 字符不足：2 / 3")));
});

test("S6 与 S7 只告警，不拉低 ok", () => {
  const result = evaluateScene(
    { ...scene, states: ["hover"] },
    files('<div className="bg-primary" />\n<h1>一</h1><h1>二</h1><h3>三</h3>')
  );
  assert.equal(result.ok, true);
  assert.equal(result.errors.length, 0);
  assert.ok(result.warnings.some((w) => w.includes("S6 缺少交互状态：hover")));
  assert.ok(result.warnings.some((w) => w.includes("2 个 h1")));
  assert.ok(result.warnings.some((w) => w.includes("h3 之前没有 h2")));
});

test("S8 检查 entry 与 include 匹配", () => {
  const result = evaluateScene(scene, []);
  assert.ok(result.errors.some((e) => e.includes("S8 entry 不存在")));
  assert.ok(result.errors.some((e) => e.includes("S8 include 没有匹配到文件")));
});

test("预览 tabs 与菜单从 SCENES 派生，只保留非场景静态标签", () => {
  const panel = readFileSync("components/editor/theme-preview-panel.tsx", "utf8");

  assert.match(
    panel,
    /import\s*\{[^}]*\bSCENES\b[^}]*\}\s*from\s*"@\/components\/examples\/scenes\.generated"/
  );
  assert.match(panel, /TAB_SCENES\.map/);
  assert.match(panel, /MENU_SCENES\.map/);
  assert.match(panel, /SCENES\.map/);

  const staticValues = new Set(
    [...panel.matchAll(/value="([a-z-]+)"/g)].map((match) => match[1]!)
  );
  const nonSceneBlock = panel.match(/NON_SCENE_TABS = \[([^\]]+)\]/);
  assert.ok(nonSceneBlock, "theme-preview-panel 必须导出 NON_SCENE_TABS");
  const nonScene = new Set([...nonSceneBlock[1]!.matchAll(/"([a-z-]+)"/g)].map((m) => m[1]!));
  assert.deepEqual([...staticValues].sort(), [...nonScene].sort());

  for (const scene of SCENES) {
    assert.ok(
      panel.includes(`handleTabChange("${scene.id}")`) === false,
      "场景 tab 不应再手写 id"
    );
  }
});

test("场景 preview 布局字段校验与默认值", () => {
  const parsed = parseScenesConfig({
    version: 1,
    scenes: [{ ...scene }],
  });
  assert.deepEqual(parsed.config.scenes[0]!.preview, {
    placement: "tab",
    hideBelowMd: false,
    container: false,
    scrollClassName: "",
    frameClassName: "",
    showScrollbar: false,
  });

  assert.throws(
    () =>
      parseScenesConfig({
        version: 1,
        scenes: [{ ...scene, preview: { placement: "drawer" } }],
      }),
    /placement 只能是 tab \/ menu/
  );
  assert.throws(
    () =>
      parseScenesConfig({
        version: 1,
        scenes: [{ ...scene, preview: { placement: "tab", hideBelowMd: "yes" } }],
      }),
    /hideBelowMd 必须是布尔值/
  );
  assert.throws(
    () =>
      parseScenesConfig({
        version: 1,
        scenes: [{ ...scene, preview: { placement: "tab", extra: true } }],
      }),
    /未知字段 extra/
  );

  const placements = Object.fromEntries(SCENES.map((item) => [item.id, item.preview.placement]));
  assert.equal(placements.cards, "tab");
  assert.equal(placements.marketing, "tab");
  assert.equal(placements.mail, "menu");
  assert.equal(placements.typography, "menu");
});

test("加载器 key 与清单 id 一一对应", () => {
  const panel = readFileSync("components/editor/theme-preview-panel.tsx", "utf8");
  const loadersBlock = panel.match(/SCENE_LOADERS[^{]*\{([\s\S]*?)\n\};/);
  assert.ok(loadersBlock, "theme-preview-panel 必须导出 SCENE_LOADERS");
  const loaderKeys = [...loadersBlock[1]!.matchAll(/^\s{2}([a-z-]+):/gm)].map((m) => m[1]!).sort();
  assert.deepEqual(loaderKeys, [...SCENES.map((item) => item.id)].sort());
});
