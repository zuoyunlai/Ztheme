#!/usr/bin/env node
/**
 * 可再分发预设包（借鉴 iTerm2-Color-Schemes 的 `gen.py --redistributable`）。
 *
 * 动机：许可台账回答了「这套能不能再分发」，但没有任何东西**消费**这个答案——
 * 真要做白标、离线包、给第三方打包时，还是得有人对着表手工挑。
 * 这里把「只有 SPDX 许可的预设」一键导出成一个自描述目录：
 *
 *   <out>/presets/<slug>.json            扁平令牌（与编辑器 tab、/tokens.flat 同源）
 *   <out>/presets/<slug>.css             index.css（Tailwind v4 + oklch，与编辑器「代码」面板一致）
 *   <out>/presets/<slug>-registry.json   shadcn registry item（name = slug，可直接 add）
 *   <out>/MANIFEST.json                  本次导出包含什么、每条的许可与来源、被跳过了哪些
 *
 * 被跳过的（unknown / nonfree）会**写进 MANIFEST 的 skipped 列表**，而不是静默消失——
 * 打包方需要知道「少的那几套为什么不在」。
 *
 * 用法：
 *   npm run export:redistributable -- --out ../ztheme-redistributable
 *   （不给 --out 直接报用法并退出 2：本仓内不设默认输出目录，避免产物误入库）
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { buildFlatTokenDocument } from "../utils/export/flat-token";
import { isRedistributableLicense } from "../utils/license-id";
import { generateThemeRegistryItemFromStyles } from "../utils/registry/themes";
import { generateThemeCode } from "../utils/theme-style-generator";
import { defaultPresets } from "../utils/theme-presets";
import { mergePresetWithDefaults } from "../utils/theme-preset-defaults";

type LedgerEntry = { license?: string; source?: string; note?: string };
type Ledger = { items?: Record<string, LedgerEntry> };

const argOf = (name: string): string | undefined => {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
};

const outDir = argOf("--out");
if (!outDir || outDir.startsWith("--")) {
  console.error(
    "[export:redistributable] 需要 --out <目录>：\n" +
      "  npm run export:redistributable -- --out ../ztheme-redistributable\n" +
      "本仓内不设默认输出目录，避免导出物误提交。"
  );
  process.exit(2);
}

const ledger = JSON.parse(readFileSync(join("data", "preset-licenses.json"), "utf8")) as Ledger;
const items = ledger.items ?? {};

const presetsDir = join(outDir, "presets");
mkdirSync(presetsDir, { recursive: true });

const included: {
  slug: string;
  license: string;
  source: string;
  note?: string;
  files: { flat: string; css: string; registry: string };
}[] = [];
const skipped: { slug: string; license: string; reason: string }[] = [];

for (const slug of Object.keys(defaultPresets).sort()) {
  const preset = defaultPresets[slug] as { label?: string; styles: never };
  const entry = items[slug];
  const license = entry?.license ?? "unknown";

  if (!isRedistributableLicense(license)) {
    skipped.push({
      slug,
      license,
      reason: license === "unknown" ? "授权不明，不能随包分发" : "许可不允许再分发",
    });
    continue;
  }

  const styles = mergePresetWithDefaults(preset.styles);
  const displayName = preset.label ?? slug;

  const flat = buildFlatTokenDocument({ name: displayName, styles });
  const css = generateThemeCode({ styles, currentMode: "light" }, "oklch", "4");
  const registry = generateThemeRegistryItemFromStyles(slug, styles);

  // MANIFEST 里统一用 /，这样在 Windows 打包、Linux 消费才不会拿到反斜杠路径
  const files = {
    flat: "presets/" + slug + ".json",
    css: "presets/" + slug + ".css",
    registry: "presets/" + slug + "-registry.json",
  };
  const write = (rel: string, text: string) =>
    writeFileSync(join(outDir, ...rel.split("/")), text, "utf8");
  write(files.flat, JSON.stringify(flat, null, 2) + "\n");
  write(files.css, css.endsWith("\n") ? css : css + "\n");
  write(files.registry, JSON.stringify(registry, null, 2) + "\n");

  included.push({
    slug,
    license,
    source: entry?.source ?? "",
    ...(entry?.note ? { note: entry.note } : {}),
    files,
  });
}

const manifest = {
  $comment:
    "Ztheme 可再分发预设包。只含台账里许可为 SPDX 标识符的预设；被跳过的条目在 skipped 里，" +
    "附原因与当前登记的许可。每套三种产物：扁平令牌 JSON（颜色带 _hex/_rgb/_hsl/_oklch 投影）、" +
    "index.css（Tailwind v4 + oklch，与编辑器代码面板一致）、shadcn registry item（name = slug）。",
  tool: "scripts/export-presets.ts",
  generatedAt: new Date().toISOString(),
  count: included.length,
  skippedCount: skipped.length,
  items: included,
  skipped,
};
writeFileSync(join(outDir, "MANIFEST.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");

console.log(
  "[export:redistributable] 写出 " + included.length + " 套到 " + presetsDir +
    "；跳过 " + skipped.length + " 套（" + skipped.map((s) => s.slug + ":" + s.license).join("、") + "）"
);
