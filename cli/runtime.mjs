import { createHash } from "node:crypto";
import { readdirSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";

import postcss from "postcss";

/**
 * 默认端点：本机开发服务器。
 *
 * Ztheme 站点尚未上线公网，所以默认指向本地；自托管部署后用 ZTHEME_BASE 覆盖。
 */
export const DEFAULT_BASE = "http://localhost:3001";

export const BASE = (process.env.ZTHEME_BASE ?? DEFAULT_BASE).replace(/\/$/, "");

export const argv = process.argv.slice(2).flatMap((arg) => {
  // 统一 `--name=value`：命令实现都按 `--name value` 读取；拆开后再做
  // 白名单校验，避免 `--file=x.css` 被当成未知参数。
  if (!arg.startsWith("--")) return [arg];
  const eq = arg.indexOf("=");
  if (eq < 0) return [arg];
  return [arg.slice(0, eq), arg.slice(eq + 1)];
});
export const cmd = argv[0];
export const positionals = argv.slice(1).filter((a) => !a.startsWith("--"));
export const flags = new Set(argv.filter((a) => a.startsWith("--")).map((a) => a.replace(/^--/, "")));
export const outDir = (() => {
  const i = argv.indexOf("--out");
  return i >= 0 ? argv[i + 1] : "ztheme";
})();

/** 预设 slug：CLI 只会写这个形态的文件名，拒绝路径分隔符与点段。 */
export const isValidSlug = (slug) => typeof slug === "string" && /^[a-z0-9][a-z0-9-]*$/.test(slug);

export const die = (msg) => {
  console.error("[ztheme] " + msg);
  process.exit(1);
};

/**
 * 连不上站点时的提示。
 *
 * 裸的 "fetch failed" 对第一次用的人毫无信息量：他不知道站点在哪，
 * 也不知道该改哪个环境变量。
 */
export const unreachableHint = () =>
  "连不上 Ztheme 站点（" + BASE + "）。" +
  (BASE === DEFAULT_BASE
    ? "站点尚未上线公网：请先在本地跑起 Ztheme（npm run dev，默认 3001 端口），" +
      "或用 ZTHEME_BASE 指向你的自托管实例。"
    : "确认该地址可访问，或用 ZTHEME_BASE 指向别的实例。");

export const failWith = (msg, code = 1) => {
  console.error("[ztheme] " + msg);
  process.exit(code);
};

/**
 * 网络抖动的有限重试：并行 CI / 本机端口刚就绪时，单次 fetch 失败不应
 * 直接把整次 check 判成失败。只重试网络异常，HTTP 4xx/5xx 原样返回。
 * 5 次尝试覆盖约 2.5 秒，连续失败到第 5 次基本可以判定站点不可达。
 */
export const fetchWithRetry = async (url, init, attempts = 5) => {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      // 服务端接受连接但不响应时，没有超时的 fetch 会一直挂住；CI 只能靠
      // job timeout 兜底。每次尝试独立计时，超时按网络异常重试。
      const signal = init?.signal ?? AbortSignal.timeout(10_000);
      return await fetch(url, { ...init, signal });
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
      }
    }
  }
  throw lastError;
};

export const getJson = async (path) => {
  let res;
  try {
    res = await fetchWithRetry(BASE + path);
  } catch {
    die(unreachableHint());
  }
  if (!res.ok) die("请求失败 " + res.status + "：" + BASE + path);
  return res.json();
};

/**
 * 可选端点：旧站点没有该路由时返回 null，不阻断 init。
 * 场景契约属于增强信息，缺失只跳过对应小节。
 *
 * 注意区分两种失败：**端点不存在**（HTTP 非 2xx）只跳过小节；
 * **网络不可达**要报错——否则 init 会在站点连不上的情况下静默生成一份缺小节的 AGENTS.md。
 */
export const getJsonOptional = async (path) => {
  let res;
  try {
    res = await fetchWithRetry(BASE + path);
  } catch {
    die(unreachableHint());
  }
  if (!res.ok) return null;
  return await res.json();
};

/**
 * 真正“可选”的读取：网络不可达也返回 null。
 *
 * 只给 audit 用：README 承诺「拉不到主题只关闭 token 建议，不阻断扫描」。
 * init 的 getJsonOptional 仍要在站点不可达时报错，避免生成缺小节的 AGENTS.md。
 */
export const tryGetJson = async (path) => {
  let res;
  try {
    res = await fetchWithRetry(BASE + path);
  } catch {
    return null;
  }
  if (!res.ok) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
};

/**
 * 对比度契约的唯一真源：站点 /r/themes/<slug>/rules 的 checks 字段
 * （对应 data/preset-checks.json）。CLI 不再自己维护一份阈值。
 */
let checksPromise = null;
export const getChecks = async () => {
  if (!checksPromise) {
    checksPromise = (async () => {
      const reg = await getJson("/r/themes/registry.json");
      const slug = (reg.items ?? [])[0]?.name;
      if (!slug) die("registry 为空，拿不到检查契约");
      const res = await getJson("/r/themes/" + slug + "/rules");
      const checks = res.checks;
      if (!checks?.pairs?.length) die("规则接口未返回 checks 契约（站点版本过旧？）");
      return checks;
    })();
  }
  return checksPromise;
};

const modeOfSelector = (selector) => {
  const normalized = selector.trim().replace(/\s+/g, " ");
  if (normalized === ":root") return "light";
  // 兼容 html.dark / :root.dark：取最后一个复合选择器判断，避免把 `.dark .card` 当成主题块
  const lastCompound = normalized.split(/[\s>+~]+/).pop() ?? "";
  return lastCompound.endsWith(".dark") ? "dark" : null;
};

/**
 * 从一份 CSS 里抠出 :root 与 .dark 的变量。
 *
 * 用 postcss 走 AST，而不是 indexOf 找块：旧实现只按第一个 ":root" / ".dark"
 * 字符串定位，再用 indexOf("{") / indexOf("}") 截块，于是
 * 「选择器在 @media / @layer 里」「注释里有花括号」「同名选择器出现多次」
 * 都会取错块或取空。AST 遍历天然处理这些结构，且末行缺分号照样能读。
 *
 * 只取规则块的**直接**声明（不递归子规则）；同名选择器按源码顺序合并，
 * 后者覆盖前者，与 CSS 层叠一致。语法错误按「没有变量」处理，
 * 交给调用方当成无主题 CSS 跳过，而不是让整次检查崩溃。
 */
export const parseCssVars = (text) => {
  const modes = { light: {}, dark: {} };
  let root;
  try {
    root = postcss.parse(text);
  } catch {
    return modes;
  }
  root.walkRules((rule) => {
    for (const selector of rule.selector.split(",")) {
      const mode = modeOfSelector(selector);
      if (!mode) continue;
      for (const node of rule.nodes ?? []) {
        if (node.type !== "decl" || !node.prop.startsWith("--") || node.prop.length <= 2) continue;
        modes[mode][node.prop.slice(2)] = node.value.replace(/\s+/g, " ").trim();
      }
    }
  });
  return modes;
};

/** 把 --file 的参数展开成文件列表：目录则递归收 .css。 */
export const expandCssTargets = (input) => {
  const out = [];
  // 符号链接成环时 realpath + visited 既防无限递归，也避免同一文件被重复扫描。
  const visited = new Set();
  const walk = (p) => {
    const real = realpathSync(p);
    if (visited.has(real)) return;
    visited.add(real);
    const st = statSync(real);
    if (st.isDirectory()) {
      for (const name of readdirSync(real)) {
        if (name === "node_modules" || name === ".next" || name === ".git") continue;
        walk(join(real, name));
      }
      return;
    }
    if (/\.css$/i.test(p)) out.push(p);
  };
  walk(input);
  return out;
};

/**
 * 判定交给站点：POST /r/check（服务端 utils/contrast-check.ts 的唯一实现）。
 *
 * 为什么不自带：CLI 是纯 .mjs、发布在 npm 上，import 不了本仓 TS；自带一份就必然
 * 与门禁漂移。0.0.2 的实测就是四种颜色写法全部被静默跳过，然后打印「对比度全部达标」——
 * 假绿比不检查更危险。
 *
 * 返回 { fails, warns, unknown }，其中 unknown 不是通过。
 */
export const postCheck = async (vars, assertions) => {
  const res = await fetchWithRetry(BASE + "/r/check", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      light: vars.light,
      dark: vars.dark,
      ...(assertions ? { assertions } : {}),
    }),
  });
  if (res.status === 404) {
    die("站点没有 /r/check 接口（版本过旧？）——请升级站点，或改用 ztheme-cli@0.0.3 之前的 check");
  }
  if (!res.ok) die("判定请求失败 " + res.status + "：" + BASE + "/r/check");
  const body = await res.json();
  if (!Array.isArray(body.fails) || !Array.isArray(body.warns)) die("判定响应格式不对（缺 fails/warns）");
  return {
    fails: body.fails,
    warns: body.warns,
    unknown: Array.isArray(body.unknown) ? body.unknown : [],
    assertionResults: Array.isArray(body.assertionResults) ? body.assertionResults : undefined,
    // 分档明细与非文本 advisory：新站点才有；旧站点缺这两个字段时按 undefined 处理，不报错
    byTier: body.byTier && typeof body.byTier === "object" ? body.byTier : undefined,
    advisory: Array.isArray(body.advisory) ? body.advisory : undefined,
    // 项目侧 CJK：站点只对「声明了的字体令牌」下结论；旧站点没有这个字段
    cjk:
      body.cjk && typeof body.cjk === "object" && Array.isArray(body.cjk.checks)
        ? body.cjk
        : undefined,
  };
};

/** 主题 cssVars 的稳定摘要：锁定文件用它判「站点主题是否变了」。 */
export const digestOf = (value) =>
  createHash("sha256").update(JSON.stringify(value ?? null)).digest("hex").slice(0, 16);

export const LOCK_DIR = ".ztheme";
export const LOCK_FILE = join(LOCK_DIR, "theme-lock.json");

/** 支持 --name value 与 --name=value；缺值返回 undefined */
export const valueOf = (name) => {
  const prefix = "--" + name + "=";
  const inline = argv.find((arg) => arg.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);
  const index = argv.indexOf("--" + name);
  if (index < 0) return undefined;
  const value = argv[index + 1];
  return value && !value.startsWith("--") ? value : undefined;
};
