import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";

import { TOKENS, toCss } from "../css.mjs";
import {
  BASE,
  LOCK_DIR,
  LOCK_FILE,
  argv,
  die,
  digestOf,
  failWith,
  flags,
  getChecks,
  getJson,
  getJsonOptional,
  isValidSlug,
  positionals,
  postCheck,
} from "../runtime.mjs";

export const initTheme = async () => {
  const slug = positionals[0] ?? die("缺少 slug：ztheme init <slug>");
  if (!isValidSlug(slug)) failWith("slug 非法：" + slug + "（只允许小写字母、数字与连字符）", 2);
  const dirAt = argv.indexOf("--dir");
  const root = dirAt >= 0 ? argv[dirAt + 1] : ".";

  const [item, rulesRes, checks, scenesRes] = await Promise.all([
    getJson("/r/themes/" + slug),
    getJson("/r/themes/" + slug + "/rules"),
    getChecks(),
    getJsonOptional("/r/scenes"),
  ]);
  const assertions = rulesRes.assertions ?? [];
  if (!assertions.length) die("该主题没有返回 assertions（站点版本过旧？）");

  const outDir = join(root, "ztheme");
  const cssFile = resolve(outDir, slug + ".css");
  if (!cssFile.startsWith(resolve(outDir) + sep)) failWith("输出路径越界：" + cssFile, 2);
  if (existsSync(cssFile) && !flags.has("force")) {
    failWith("文件已存在：" + cssFile + "（确认覆盖请加 --force）", 2);
  }
  mkdirSync(outDir, { recursive: true });
  // 给用户看/写进 AGENTS.md 的路径一律相对项目根：--dir 常是绝对路径，
  // 而 globals.css 与 AGENTS.md 都在项目根，绝对路径贴进去既不可移植也难看
  const relCss = "ztheme/" + slug + ".css";
  writeFileSync(cssFile, toCss(slug, item, BASE));

  const agentsFile = join(root, "AGENTS.md");
  const begin = "<!-- ztheme:begin -->";
  const end = "<!-- ztheme:end -->";
  const lightVars = item.cssVars?.light ?? {};
  const darkVars = item.cssVars?.dark ?? {};
  const tokenLines = TOKENS.filter((t) => lightVars[t] !== undefined).map(
    (t) => "| --" + t + " | " + String(lightVars[t]) + " | " + String(darkVars[t] ?? "（同亮色）") + " |"
  );
  // 站点版本过旧或被代理时 scenes 可能不是数组：只跳过可选段落，不让 init 崩掉
  const sceneIds = Array.isArray(scenesRes?.scenes)
    ? scenesRes.scenes
        .slice(0, 4)
        .map((scene) => (scene && typeof scene.id === "string" ? scene.id : ""))
        .filter(Boolean)
    : [];
  const block = [
    begin,
    "## 本项目设计系统（Ztheme · " + slug + "）",
    "",
    "主题来源：" + BASE + "/r/themes/" + slug + " ；规则：" + BASE + "/r/themes/" + slug + "/rules",
    "",
    "改配色后的硬性验收（必须跑，别只看截图）：",
    "",
    "    npx ztheme-cli check --file " + relCss + " --rules " + slug + " --strict",
    "",
    "提交前自查（必须跑，别只看截图）：",
    "",
    "    npx ztheme-cli audit --json",
    "",
    "### 可判定断言",
    "",
    ...assertions.map((a) => "- " + a.kind + (a.token ? "（" + a.token + "）" : "") + " 应为 " + a.expect),
    "",
    ...(sceneIds.length
      ? [
          "### 场景契约",
          "",
          "本项目的页面应遵守场景自检（禁止硬编码颜色、必须使用语义 token）：",
          "    " + BASE + "/r/scenes",
          "新增页面时先选一个最接近的场景（" +
            sceneIds.join(" / ") +
            "…），按它的 tokens 清单落色。",
          "",
        ]
      : []),
    "### 建议（不是硬约束，硬约束见上）",
    "",
    ...((rulesRes.rules && rulesRes.rules.advisory) || []).map((f) => "- " + f),
    "",
    "### 令牌",
    "",
    "| 令牌 | light | dark |",
    "|---|---|---|",
    ...tokenLines,
    end,
  ].join("\n");

  const existing = existsSync(agentsFile) ? readFileSync(agentsFile, "utf8") : "";
  let nextAgents;
  const bIdx = existing.indexOf(begin);
  const eIdx = existing.indexOf(end);
  if (bIdx >= 0 && eIdx > bIdx) {
    nextAgents = existing.slice(0, bIdx) + block + existing.slice(eIdx + end.length);
  } else {
    nextAgents = existing ? existing.replace(/\s*$/, "") + "\n\n" + block + "\n" : "# AGENTS\n\n" + block + "\n";
  }
  writeFileSync(agentsFile, nextAgents);

  mkdirSync(join(root, LOCK_DIR), { recursive: true });
  const verdict = await postCheck({ light: lightVars, dark: darkVars }, assertions);
  const lock = {
    slug,
    label: item.cssVars?.theme?.label ?? slug,
    base: BASE,
    lockedAt: new Date().toISOString(),
    themeDigest: digestOf(item.cssVars),
    // 批次 D：锁住令牌快照，upgrade --check 才能逐项 diff；站点返回验证结论时一并记录
    tokens: { light: lightVars, dark: darkVars },
    ...(rulesRes.verified
      ? { verifiedOk: !!rulesRes.verified.ok, verifiedAt: new Date().toISOString() }
      : {}),
    boundary: checks.boundary ?? 2.6,
    pairs: checks.pairs,
    assertions,
    result: {
      fails: verdict.fails,
      warns: verdict.warns,
      unknown: verdict.unknown,
      assertionFails: (verdict.assertionResults ?? []).filter((r) => !r.ok).map((r) => r.about),
    },
  };
  writeFileSync(join(root, LOCK_FILE), JSON.stringify(lock, null, 2) + "\n");

  console.log("已写入 " + cssFile);
  console.log("已写入 " + agentsFile + "（标记块 " + begin + "）");
  console.log("已写入 " + join(root, LOCK_FILE) + "（digest " + lock.themeDigest + "）");
  console.log("");
  console.log("下一步：把主题 import 进 globals.css（放在 Tailwind 之后）：");
  console.log("  @import \"" + relCss + "\";");
};
