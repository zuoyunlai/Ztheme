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

  // Create public/r directory if it doesn't exist
  const publicDir = path.join(process.cwd(), "public", "r", "themes");
  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }

  // Write the registry file
  const registryPath = path.join(publicDir, "registry.json");
  fs.writeFileSync(registryPath, JSON.stringify(registry, null, 2));
  console.log(`Registry file generated at ${registryPath}`);
}

generateRegistry();
