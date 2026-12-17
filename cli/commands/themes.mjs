import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";

import { toCss } from "../css.mjs";
import {
  BASE,
  die,
  failWith,
  flags,
  getJson,
  isValidSlug,
  outDir,
  positionals,
  valueOf,
} from "../runtime.mjs";

export const listThemes = async () => {
  const reg = await getJson("/r/themes/registry.json");
  const items = reg.items ?? [];
  console.log("共 " + items.length + " 套（" + BASE + "）");
  for (const it of items) console.log("  " + it.name);
};

export const showTheme = async () => {
  const slug = positionals[0] ?? die("缺少 slug");
  const item = await getJson("/r/themes/" + slug);
  console.log(JSON.stringify(item, null, 2));
};

export const addTheme = async () => {
  const slug = positionals[0] ?? die("缺少 slug");
  if (!isValidSlug(slug)) failWith("slug 非法：" + slug + "（只允许小写字母、数字与连字符）", 2);
  const item = await getJson("/r/themes/" + slug);
  const css = toCss(slug, item, BASE);

  // --patch：把主题包进标记块，幂等；--dry-run 只报不写
  const patchTarget = valueOf("patch");
  if (patchTarget !== undefined) {
    const target = patchTarget;
    if (!target) die("--patch 需要一个 globals.css 路径");
    if (!existsSync(target)) die("文件不存在：" + target);
    const begin = "/* ztheme:begin " + slug + " */";
    const end = "/* ztheme:end " + slug + " */";
    const marker = begin + "\n" + css + end + "\n";
    const raw = readFileSync(target, "utf8");
    const bIdx = raw.indexOf(begin);
    const eIdx = raw.indexOf(end);
    let next;
    let action;
    if (bIdx >= 0 && eIdx > bIdx) {
      const after = raw.slice(eIdx + end.length);
      let rest;
      if (after.startsWith("\r\n")) rest = after.slice(2);
      else if (after.startsWith("\n")) rest = after.slice(1);
      else rest = after;
      next = raw.slice(0, bIdx) + marker + rest;
      action = "replace";
    } else {
      const sep = raw.endsWith("\n") ? "\n" : "\n\n";
      next = raw + sep + marker;
      action = "append";
    }
    const delta = next.length - raw.length;
    if (flags.has("dry-run")) {
      console.log("[dry-run] " + target + " → " + action + " 标记块（" + begin + "），字节变化 " + (delta >= 0 ? "+" : "") + delta);
      console.log("[dry-run] 未写入任何文件");
      return;
    }
    writeFileSync(target, next);
    console.log("已" + (action === "append" ? "追加到" : "替换进") + " " + target + "（标记块 " + slug + "）");
    return;
  }

  if (flags.has("print")) {
    console.log(css);
    return;
  }
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, slug + ".css");
  const resolved = resolve(file);
  const root = resolve(outDir);
  if (!resolved.startsWith(root + sep)) failWith("输出路径越界：" + file, 2);
  if (existsSync(file) && !flags.has("force")) {
    failWith("文件已存在：" + file + "（确认覆盖请加 --force）", 2);
  }
  writeFileSync(file, css);
  console.log("已写入 " + file);
  console.log("在 globals.css 顶层加一行（注意放在 Tailwind 之后，覆盖优先）：");
  console.log("  @import \"./" + file.replace(/\\/g, "/") + "\";");
};
