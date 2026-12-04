#!/usr/bin/env node
/**
 * 中文子集字体门禁（Ztheme Han）。
 *
 * 风险：子集字体只包含「构建时源码里出现的字形」。以后新增中文文案、改预设名、
 * 加新的界面字符串时，新字形不在子集里，页面会静默回退到系统中文——
 * 看起来「还能看」，但字体一致性悄悄丢了，而且没有任何报错。
 *
 * 这里做的事：
 *   1. 重新扫描源码字形集，与 data/cjk-glyph-coverage.json 比对，列出新增字形；
 *   2. 校验 woff2 文件、CSS、清单条目、OFL 许可文本都在;
 *   3. 有缺口即 exit 1 并提示重跑 `python scripts/build-cjk-font.py`。
 *
 * 用法：node --import tsx scripts/check-cjk-font.ts [--strict]
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const SCAN_DIRS = ["app", "components", "utils", "lib", "config", "data"];
const COVERAGE = join("data", "cjk-glyph-coverage.json");
const MANIFEST = join("data", "local-fonts.json");
const CSS = join("public", "fonts", "zh-fonts.css");
const FAMILIES = ["Ztheme Han", "Ztheme Han Serif"] as const;

function collectSourceGlyphs(): Set<string> {
  const glyphs = new Set<string>();
  const visit = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      const stat = statSync(path);
      if (stat.isDirectory()) {
        if (name === "node_modules" || name === ".next" || name === ".git") continue;
        visit(path);
        continue;
      }
      if (!/\.(ts|tsx|json)$/.test(name)) continue;
      for (const char of readFileSync(path, "utf-8")) {
        if (
          (char >= "\u3400" && char <= "\u9fff") ||
          (char >= "\uf900" && char <= "\ufaff")
        ) {
          glyphs.add(char);
        }
      }
    }
  };
  for (const dir of SCAN_DIRS) visit(dir);
  return glyphs;
}

function main(): void {
  const strict = process.argv.includes("--strict");
  const problems: string[] = [];
  const notes: string[] = [];

  if (!existsSync(COVERAGE)) {
    console.error(`[check:cjk-font] 缺少 ${COVERAGE}：先跑 python scripts/build-cjk-font.py`);
    process.exit(1);
  }

  const coverage = JSON.parse(readFileSync(COVERAGE, "utf8")) as {
    builtAt?: string;
    glyphCount?: number;
    families?: string[];
    glyphs?: string;
  };
  const covered = new Set(Array.from(coverage.glyphs ?? ""));
  const scanned = collectSourceGlyphs();
  const missing = [...scanned].filter((char) => !covered.has(char));

  notes.push(
    `[check:cjk-font] 子集构建于 ${coverage.builtAt ?? "?"}，覆盖 ${covered.size} 字形；源码现用 ${scanned.size} 个`
  );

  if (missing.length > 0) {
    problems.push(
      `源码里有 ${missing.length} 个新字形不在子集内：${missing.slice(0, 20).join("")}${
        missing.length > 20 ? "…" : ""
      }——跑 python scripts/build-cjk-font.py 重建`
    );
  }

  const manifest = existsSync(MANIFEST)
    ? (JSON.parse(readFileSync(MANIFEST, "utf8")) as {
        families?: Record<string, { files?: Record<string, string>; license?: string }>;
      })
    : null;
  const css = existsSync(CSS) ? readFileSync(CSS, "utf8") : "";

  for (const family of FAMILIES) {
    const entry = manifest?.families?.[family];
    if (!entry) {
      problems.push(`data/local-fonts.json 里没有 "${family}" 条目`);
      continue;
    }
    if (entry.license !== "OFL-1.1") problems.push(`"${family}" 的 license 应为 OFL-1.1`);
    for (const weight of ["400", "700"]) {
      const file = entry.files?.[weight];
      if (!file) {
        problems.push(`"${family}" 缺 ${weight} 的文件路径`);
        continue;
      }
      const path = join("public", file.replace(/^\//, ""));
      if (!existsSync(path)) problems.push(`缺文件 ${file}`);
      else if (readFileSync(path).byteLength < 50_000)
        problems.push(`${file} 体积异常（可能不是完整子集）`);
    }
    if (!css.includes(`font-family: "${family}"`)) {
      problems.push(`public/fonts/zh-fonts.css 缺 "${family}" 的 @font-face`);
    }
  }

  for (const slug of ["zh-sans", "zh-serif"]) {
    if (!existsSync(join("public", "fonts", "local", slug, "OFL.txt"))) {
      problems.push(`缺 OFL 许可文本 public/fonts/local/${slug}/OFL.txt`);
    }
  }

  for (const note of notes) console.log(note);
  if (problems.length === 0) {
    console.log("[check:cjk-font] 子集、文件、CSS、许可与清单一致");
    return;
  }
  console.error(`[check:cjk-font] ${problems.length} 处问题：`);
  for (const problem of problems) console.error("  × " + problem);
  if (strict || missing.length > 0) process.exit(1);
}

main();
