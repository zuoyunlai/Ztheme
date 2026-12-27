#!/usr/bin/env node
/**
 * DSH 主题导入冒烟（M0：发布前兼容检查，不是产品功能）。
 *
 * 背景：ztheme 与 dsh-zhuoer-theme 目前只有一条单向链路——把 ztheme 主题分享链接
 * 填进插件管理面板输入框，插件宿主代理只读抓取公开 registry（/r/themes/<slug>）与
 * 分享页标题，再用插件自己的 ztheme-import.js 转成 custom spec，DSH 用该主题渲染。
 * 0.7.36 / 0.7.37 的 npm 包缺 themes.mjs 导致安装后插件无法加载（issue #9），
 * 0.7.38 补回并加了包内闭包对账门。
 *
 * 本冒烟按插件宿主的同一路径、同一转换函数执行：
 *   parseZthemeShareUrl → GET /r/themes/<slug>（+ 分享页 title，失败不阻断）
 *   → zthemeToSpec(...) → 校验 spec 形状与令牌值
 * 它不启动 DSH 宿主、不写插件配置、不改任何文件，也不回写 ztheme。
 *
 * 用法：
 *   node scripts/check-dsh-import.mjs [--url <分享链接>] [--json] [--print-spec]
 *   npm run check:dsh-import -- --url https://www.ztheme.com.cn/themes/modern-minimal
 *
 * 插件定位顺序：--plugin <dir> → DSH_ZHUOER_THEME_DIR → $DSH_HOME/profiles/<name>/
 * node_modules/dsh-zhuoer-theme（$DSH_HOME 默认 ~/.dsh）。
 *
 * 退出码：0 通过；1 导入失败/校验不通过（含插件版本 < 0.7.38）；2 配置错误（找不到插件等）。
 * 网络依赖：需要访问 ztheme 公开站点；离线环境会明确报 fetch 失败，不算通过。
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const MIN_PLUGIN_VERSION = "0.7.38";
const DEFAULT_SHARE_URL = "https://www.ztheme.com.cn/themes/modern-minimal";
const FETCH_TIMEOUT_MS = 20000;

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
}

function compareSemver(a, b) {
  const pa = String(a).split(/[.+-]/).slice(0, 3).map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split(/[.+-]/).slice(0, 3).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

function findPluginDir() {
  const candidates = [];
  const fromFlag = argValue("--plugin");
  if (fromFlag) candidates.push(fromFlag);
  if (process.env.DSH_ZHUOER_THEME_DIR) candidates.push(process.env.DSH_ZHUOER_THEME_DIR);
  const dshHome = process.env.DSH_HOME || join(homedir(), ".dsh");
  candidates.push(join(dshHome, "profiles", "desktop", "node_modules", "dsh-zhuoer-theme"));
  try {
    for (const name of readdirSync(join(dshHome, "profiles"))) {
      candidates.push(join(dshHome, "profiles", name, "node_modules", "dsh-zhuoer-theme"));
    }
  } catch {
    /* profiles 目录不存在时忽略 */
  }
  for (const dir of candidates) {
    if (existsSync(join(dir, "package.json")) && existsSync(join(dir, "ztheme-import.js"))) return dir;
  }
  return null;
}

async function fetchText(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { "user-agent": "ztheme-dsh-import-smoke/1" },
    redirect: "follow",
  });
  return { status: res.status, body: await res.text() };
}

function fail(code, message) {
  console.error("FAIL " + message);
  process.exit(code);
}

async function main() {
  const shareUrl = argValue("--url") || DEFAULT_SHARE_URL;
  const asJson = process.argv.includes("--json");
  const printSpec = process.argv.includes("--print-spec");

  const pluginDir = findPluginDir();
  if (!pluginDir) {
    fail(2, "找不到已安装的 dsh-zhuoer-theme（可用 --plugin <dir> 或 DSH_ZHUOER_THEME_DIR 指定）");
  }

  const pkg = JSON.parse(readFileSync(join(pluginDir, "package.json"), "utf8"));
  const version = String(pkg.version || "");
  if (compareSemver(version, MIN_PLUGIN_VERSION) < 0) {
    fail(1, `dsh-zhuoer-theme ${version} 低于最低要求 ${MIN_PLUGIN_VERSION}（0.7.36/0.7.37 缺 themes.mjs，安装后无法加载）`);
  }

  const conversion = await import(pathToFileURL(join(pluginDir, "ztheme-import.js")).href);
  const themesMod = await import(pathToFileURL(join(pluginDir, "themes.mjs")).href);
  const { parseZthemeShareUrl, zthemeToSpec, ZTHEME_ORIGIN } = conversion;
  const { THEMES, THEME_IDS } = themesMod;

  const slug = parseZthemeShareUrl(shareUrl);
  if (!slug) {
    fail(1, `分享链接不合法：${shareUrl}（应形如 ${ZTHEME_ORIGIN}/themes/<slug> 或 ${ZTHEME_ORIGIN}/r/themes/<slug>）`);
  }

  // 1. 公开 registry（与插件 index.js 同一路径）
  const regUrl = `${ZTHEME_ORIGIN}/r/themes/${slug}`;
  let reg;
  try {
    reg = await fetchText(regUrl);
  } catch (e) {
    fail(1, `抓取 registry 失败（${regUrl}）：${String((e && e.message) || e)}`);
  }
  if (reg.status === 404) fail(1, `主题未发布或不存在：${slug}（HTTP 404）`);
  if (reg.status !== 200) fail(1, `抓取 registry 失败：HTTP ${reg.status}（${regUrl}）`);
  let item;
  try {
    item = JSON.parse(reg.body);
  } catch {
    fail(1, "registry 返回的不是合法 JSON");
  }
  if (!item || typeof item !== "object" || (!item.cssVars && !item.styles)) {
    fail(1, "registry 缺少 cssVars/styles（插件会报 bad-registry）");
  }

  // 2. 分享页标题（取不到不阻断，与插件一致）
  let title = "";
  let titleNote = "ok";
  try {
    const page = await fetchText(`${ZTHEME_ORIGIN}/themes/${slug}`);
    const m = page.status === 200 ? page.body.match(/<title>([^<]{1,200})<\/title>/i) : null;
    if (m) title = m[1];
    else titleNote = `HTTP ${page.status} / no <title>`;
  } catch (e) {
    titleNote = "fetch failed：" + String((e && e.message) || e);
  }

  // 3. 与插件宿主同一转换函数、同一内置主题表
  const built = zthemeToSpec(item, {
    title,
    slug,
    themes: THEMES,
    themeIds: THEME_IDS,
  });
  if (!built || !built.spec) fail(1, "zthemeToSpec 返回空（转换失败，插件会报 convert-failed）");
  const spec = built.spec;

  // 4. 形状与值校验（与插件侧 sanitizeCustomSpec 的输入约束对齐的冒烟子集）
  const problems = [];
  if (typeof spec.id !== "string" || !spec.id) problems.push("spec.id 缺失");
  if (typeof spec.label !== "string" || !spec.label) problems.push("spec.label 缺失");
  if (typeof spec.base !== "string" || !spec.base) problems.push("spec.base 缺失");
  if (typeof spec.radiusScale !== "number" || Number.isNaN(spec.radiusScale)) problems.push("spec.radiusScale 不是数字");
  if (!spec.font || !spec.font.body || !spec.font.chat) problems.push("spec.font.body/chat 缺失");
  for (const scheme of ["light", "dark"]) {
    const table = spec[scheme];
    if (!table || typeof table !== "object") {
      problems.push(`spec.${scheme} 缺失`);
      continue;
    }
    const entries = Object.entries(table);
    // 转换函数只产出锚点表（约 12–13 个），其余 220+ 令牌由插件客户端 sanitize/派生引擎补齐。
    if (entries.length < 8) problems.push(`spec.${scheme} 锚点过少（${entries.length}）`);
    if (!table["--dsw-alias-bg-base"]) problems.push(`spec.${scheme} 缺 --dsw-alias-bg-base`);
    if (!table["--dsw-alias-label-primary"]) problems.push(`spec.${scheme} 缺 --dsw-alias-label-primary`);
    for (const [key, value] of entries) {
      if (!/^#[0-9a-f]{6}$/i.test(String(value))) problems.push(`spec.${scheme}.${key} 不是 #rrggbb：${String(value).slice(0, 24)}`);
    }
  }
  if (problems.length > 0) fail(1, "spec 校验不通过：" + problems.slice(0, 6).join("；") + (problems.length > 6 ? ` …共 ${problems.length} 条` : ""));

  const summary = {
    ok: true,
    plugin: { dir: pluginDir, version, minVersion: MIN_PLUGIN_VERSION },
    shareUrl,
    slug,
    title: title || null,
    titleNote,
    registry: { name: item.name || null, bytes: reg.body.length },
    spec: {
      id: spec.id,
      label: spec.label,
      base: spec.base,
      font: spec.font,
      radiusScale: spec.radiusScale,
      anchorCounts: { light: Object.keys(spec.light).length, dark: Object.keys(spec.dark).length },
      dropped: Array.isArray(built.dropped) ? built.dropped.length : null,
    },
    boundary: "单向只读导入冒烟：未启动 DSH 宿主、未写插件配置、未回写 ztheme",
  };

  if (asJson) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`== DSH 主题导入冒烟：插件 ${version}（要求 ≥ ${MIN_PLUGIN_VERSION}）`);
    console.log(`   分享链接：${shareUrl} → slug=${slug}`);
    console.log(`   registry：${reg.body.length} bytes；分享页标题：${title || "（回退到 registry name）"} [${titleNote}]`);
    console.log(`   转换：${spec.label}（id=${spec.id}，base=${spec.base}，font=${spec.font.body}，radiusScale=${spec.radiusScale}）`);
    console.log(`   锚点：light ${Object.keys(spec.light).length} / dark ${Object.keys(spec.dark).length}（其余 220+ token 由插件客户端派生）；dropped ${summary.spec.dropped}`);
    console.log("OK 导入链路可用（单向只读；未启动宿主、未写配置）");
  }
  if (printSpec) console.log(JSON.stringify(spec, null, 2));
  process.exit(0);
}

main().catch((e) => fail(1, "冒烟异常：" + String((e && e.stack) || e)));
