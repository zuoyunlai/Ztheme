import fs from "fs";
import path from "path";
import { defaultPresets } from "../utils/theme-presets";
import { presetDisplayName } from "../utils/preset-names";
import { generateThemeRegistryFromPreset } from "@/utils/registry/themes";

interface ThemeRegistry {
  name: string;
  homepage: string;
  items: unknown[];
}

function generateRegistry() {
  // 不写 $schema：那只是给编辑器看的 JSON Schema 指针，装主题时 CLI 不读它，
  // 却会让对外产出带一行 ui.shadcn.com 的域名。去掉不影响 npx shadcn add。
  const registry: ThemeRegistry = {
    name: "ztheme-theme-registry",
    homepage: "https://github.com/zuoyunlai/Ztheme",
    items: [],
  };

  // Convert defaultPresets to registry items
  for (const [name, preset] of Object.entries(defaultPresets)) {
    const registryItem = generateThemeRegistryFromPreset(name);
    const item = {
      name,
      type: "registry:style",
      title: presetDisplayName(name, preset.label),
      description: `基于「${presetDisplayName(name, preset.label)}」配色的 shadcn/ui 主题。`,
      css: registryItem.css,
      cssVars: registryItem.cssVars,
    };
    registry.items.push(item);
  }

  // 两份产物、同一份内容：
  // - public/r/themes/registry.json 是运行时实际的静态入口（gitignored，构建时生成）
  // - public/r/registry.json 是历史遗留的根入口（tracked），长期没有脚本写它导致陈旧两次，
  //   自 2026-12-04 起并入生成链路；再由 check:catalog 断言它与预设集合一致。
  const themesDir = path.join(process.cwd(), "public", "r", "themes");
  const rootPath = path.join(process.cwd(), "public", "r", "registry.json");
  for (const dir of [themesDir, path.dirname(rootPath)]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
  const text = JSON.stringify(registry, null, 2);
  fs.writeFileSync(path.join(themesDir, "registry.json"), text);
  fs.writeFileSync(rootPath, text);
  console.log(`Registry files generated at ${themesDir} 与 ${rootPath}`);
}

generateRegistry();
