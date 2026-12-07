import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import { loadScenesConfig, type SceneConfig } from "../utils/scenes";
import { buildSceneRegistryItem } from "../utils/scene-registry";
import { registryBlockItemSchema } from "../utils/registry/schema";

test("marketing 分发收集完整 import 闭包并生成可移植 registry:block", () => {
  const scene = loadScenesConfig().config.scenes.find((item) => item.id === "marketing");
  assert.ok(scene);
  const item = buildSceneRegistryItem(scene);

  assert.equal(item.name, "marketing");
  assert.equal(item.type, "registry:block");
  registryBlockItemSchema.parse(item);
  assert.equal(item.files.length, 13);
  assert.ok(item.files.some((file) => file.path === "components/examples/marketing/index.tsx"));
  assert.ok(
    item.files.some((file) => file.path === "components/examples/marketing/logo-strip.tsx")
  );

  for (const file of item.files) {
    assert.ok(file.target.startsWith("components/ztheme/marketing/"), file.target);
    assert.equal(file.content.includes("@/components/examples/marketing"), false, file.path);
    assert.equal(file.content.includes("components/ztheme"), false, file.path);
  }

  const entry = item.files.find((file) => file.path === "components/examples/marketing/index.tsx");
  assert.ok(entry);
  assert.match(entry.content, /from "\.\/benefits"/);
  assert.match(entry.content, /from "\.\/testimonials"/);
  const hero = item.files.find((file) => file.path === "components/examples/marketing/hero.tsx");
  const logos = item.files.find(
    (file) => file.path === "components/examples/marketing/logo-strip.tsx"
  );
  assert.match(hero?.content ?? "", /from "@\/components\/ui\/button"/);
  assert.match(logos?.content ?? "", /from "@\/lib\/utils"/);

  assert.deepEqual(item.registryDependencies, [
    "avatar",
    "badge",
    "button",
    "card",
    "input",
    "separator",
    "tabs",
  ]);
  assert.ok(item.dependencies.some((dependency) => dependency.startsWith("lucide-react@")));
  assert.equal(
    item.dependencies.some((dependency) => dependency.startsWith("react@")),
    false
  );
  assert.ok(item.cssVars.light!.background);
  assert.ok(item.cssVars.dark!.background);
  assert.ok(item.css["@layer base"]);
});

test("分发拒绝跨场景内部依赖，避免不可预测的覆盖", () => {
  const root = mkdtempSync(join(tmpdir(), "ztheme-scene-registry-"));
  const files = {
    "package.json": "{}\n",
    "components/examples/demo/index.tsx":
      'import "@/components/examples/other";\nexport default function Demo() { return null; }\n',
    "components/examples/other.tsx": "export default function Other() { return null; }\n",
  };
  try {
    for (const [path, content] of Object.entries(files)) {
      const file = join(root, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, content);
    }
    const scene: SceneConfig = {
      id: "demo",
      label: "演示",
      entry: "components/examples/demo/index.tsx",
      include: ["components/examples/demo/**/*.tsx"],
      intent: "测试跨场景依赖",
      tokens: ["primary"],
    };
    assert.throws(() => buildSceneRegistryItem(scene, root), /只能内联自己的 examples/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
