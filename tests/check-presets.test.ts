import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const SCRIPT = join(process.cwd(), "scripts", "check-presets.ts");

type ThemeFile = {
  cssVars: {
    light: Record<string, string>;
    dark: Record<string, string>;
    theme?: { label?: string };
  };
};

type PresetSource = {
  label?: string;
  styles: {
    light: Record<string, string>;
    dark: Record<string, string>;
  };
};

// 不用 public/r/themes 的生成产物做夹具：那是构建产物且被 .gitignore 忽略，
// 干净检出（CI、新克隆）里没有，会让 npm test 直接 ENOENT。
const SOURCE_PRESETS = JSON.parse(
  readFileSync(join(process.cwd(), "data", "theme-presets.json"), "utf8")
) as Record<string, PresetSource>;

function runWithTheme(mutate: (item: ThemeFile) => void) {
  const dir = mkdtempSync(join(tmpdir(), "ztheme-presets-"));
  const source = SOURCE_PRESETS["amber-minimal"];
  assert.ok(source, "data/theme-presets.json 缺 amber-minimal");
  const original: ThemeFile = {
    cssVars: {
      light: { ...source.styles.light },
      dark: { ...source.styles.dark },
      theme: { label: source.label ?? "Amber Minimal" },
    },
  };
  mutate(original);
  writeFileSync(join(dir, "amber-minimal.json"), JSON.stringify(original), "utf8");
  writeFileSync(join(dir, "registry.json"), JSON.stringify({ items: [{ name: "amber-minimal" }] }), "utf8");
  return spawnSync(process.execPath, ["--import", "tsx", SCRIPT, "--dir", dir], { encoding: "utf8" });
}

test("缺配对令牌不再静默跳过，记为 C3-u 无法判定", () => {
  const result = runWithTheme((item) => {
    delete item.cssVars.light["primary-foreground"];
    delete item.cssVars.dark["primary-foreground"];
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /C3-u 无法判定/);
  assert.match(result.stdout, /缺令牌 primary-foreground/);
});

test("C3-u 的解析失败信息保留右括号", () => {
  const result = runWithTheme((item) => {
    item.cssVars.light.primary = "rgba(0, 0, 0, 0.5)";
    item.cssVars.dark.primary = "rgba(0, 0, 0, 0.5)";
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /半透明色需要底色）/);
  assert.doesNotMatch(result.stdout, /半透明色需要底色$/m);
});
