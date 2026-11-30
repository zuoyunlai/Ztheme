import { createHash } from "node:crypto";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * 默认端点：本机开发服务器。
 *
 * Ztheme 站点尚未上线公网，所以默认指向本地；自托管部署后用 ZTHEME_BASE 覆盖。
 */
export const DEFAULT_BASE = "http://localhost:3001";

export const BASE = (process.env.ZTHEME_BASE ?? DEFAULT_BASE).replace(/\/$/, "");

export const argv = process.argv.slice(2);
export const cmd = argv[0];
export const positionals = argv.slice(1).filter((a) => !a.startsWith("--"));
export const flags = new Set(argv.filter((a) => a.startsWith("--")).map((a) => a.replace(/^--/, "")));
export const outDir = (() => {
  const i = argv.indexOf("--out");
  return i >= 0 ? argv[i + 1] : "ztheme";
})();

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
      return await fetch(url, init);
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

/**
 * 从一份 CSS 里抠出 :root 与 .dark 的变量。
 *
 * 旧实现用正则要求每个声明以分号结尾，于是 globals.css 里最后一行的变量会被静默丢掉
 * （实测：缺分号时不报错、也不提示，只是少验一对）。现在按 ";" 切分再逐段匹配，
 * 最后一段没有分号同样认得。
 */
export const parseCssVars = (text) => {
  const blockOf = (selector) => {
    const at = text.indexOf(selector);
    if (at < 0) return {};
    const open = text.indexOf("{", at);
    const close = text.indexOf("}", open);
    if (open < 0 || close < 0) return {};
    const vars = {};
    for (const decl of text.slice(open + 1, close).split(";")) {
      const m = decl.match(/^\s*--([a-zA-Z0-9-]+)\s*:\s*([\s\S]+?)\s*$/);
      if (m) vars[m[1]] = m[2].replace(/\s+/g, " ").trim();
    }
    return vars;
  };
  return { light: blockOf(":root"), dark: blockOf(".dark") };
};

/** 把 --file 的参数展开成文件列表：目录则递归收 .css。 */
export const expandCssTargets = (input) => {
  const out = [];
  const walk = (p) => {
    const st = statSync(p);
    if (st.isDirectory()) {
      for (const name of readdirSync(p)) {
        if (name === "node_modules" || name === ".next" || name === ".git") continue;
        walk(join(p, name));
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
