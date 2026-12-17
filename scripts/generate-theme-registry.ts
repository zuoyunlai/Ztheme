import fs from "fs";
import path from "path";

import { buildPresetRegistryArtifacts } from "../utils/registry/preset-artifacts";
import { defaultPresets } from "../utils/theme-presets";

const THEMES_DIR = path.join(process.cwd(), "public", "r", "themes");
const V0_DIR = path.join(process.cwd(), "public", "r", "v0");

// Ensure directories exist
[THEMES_DIR, V0_DIR].forEach((dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Generate registry files for all presets（合并默认值 / 命名口径统一在 preset-artifacts）
Object.keys(defaultPresets).forEach((slug) => {
  const { registryItem, v0Payload } = buildPresetRegistryArtifacts(slug);

  fs.writeFileSync(
    path.join(THEMES_DIR, `${slug}.json`),
    JSON.stringify(registryItem, null, 2)
  );
  console.log(`Generated registry file for theme: ${slug}`);

  fs.writeFileSync(
    path.join(V0_DIR, `${slug}.json`),
    JSON.stringify(v0Payload, null, 2)
  );
  console.log(`Generated v0 file for theme: ${slug}`);
});
