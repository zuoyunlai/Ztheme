import { die, fetchWithRetry, getJson, flags, positionals } from "../runtime.mjs";

/**
 * ztheme verify <slug> —— 语义层对外契约的 CLI 消费者（V3）。
 *
 * 两步走，缺一不可：
 *   1. 拉：GET /r/themes/<slug>/verified 拿站点的已发布结论；
 *   2. 复算：把该主题的令牌 POST /r/check 现场判定，与结论比对。
 *
 * 只拉不复算 = 信任声明（声明可能过期）；只复算不拉 = 没在验证契约本身。
 * 两步一致才输出 PASS；结论存在但复算失败、或复算通过但结论没发布，都算 FAIL——
 * 后者说明发布面落后于管道，正是 check:verified 要防的「陈旧契约」。
 */
export const verifyThemeCommand = async () => {
  const target = positionals[0];
  if (!target) die("缺少参数：ztheme verify <slug>");

  // 1. 拉已发布结论
  const path = "/r/themes/" + target + "/verified";
  let res;
  try {
    res = await fetchWithRetry(BASE_OF() + path);
  } catch {
    die(unreachable());
  }
  if (res.status === 404) {
    if (flags.has("allow-missing")) {
      console.log("SKIP " + target + "：站点没有发布该主题的验证结论（可能是自定义主题）");
      return;
    }
    die(
      "站点没有 " + target + " 的已发布验证结论（404）。\n" +
        "  内置预设应有结论；自定义主题请用 ztheme check --file <globals.css>。" +
        (flags.has("allow-missing") ? "" : "（--allow-missing 可跳过）")
    );
  }
  if (!res.ok) die("请求失败 " + res.status + "：" + BASE_OF() + path);
  const published = await res.json();
  if (published.schema !== "ztheme.verified/1") {
    die("结论 schema 版本不支持：" + published.schema + "（需要 ztheme.verified/1，请升级 CLI）");
  }
  if (published.slug !== target) {
    die("结论 slug 不匹配：请求 " + target + "，站点返回 " + published.slug);
  }

  // 2. 拉该主题令牌并复算
  const theme = await getJson("/r/themes/" + published.slug);
  const vars = collectVars(theme.cssVars ?? {});
  const checkRes = await fetchWithRetry(BASE_OF() + "/r/check", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ light: vars.light, dark: vars.dark }),
  });
  if (!checkRes.ok) die("复算请求失败 " + checkRes.status + "：" + BASE_OF() + "/r/check");
  const recomputed = await checkRes.json();

  const publishedFails = published.contrast.fails;
  const publishedUnknown = published.contrast.unknown ?? [];
  const recomputedFails = recomputed.fails;
  const recomputedUnknown = recomputed.unknown;
  const sameSet = (left, right) =>
    left.length === right.length && left.every((item) => right.includes(item));
  const consistent =
    published.ok === (recomputedFails.length === 0 && recomputedUnknown.length === 0) &&
    sameSet(publishedFails, recomputedFails) &&
    sameSet(publishedUnknown, recomputedUnknown);

  const tier = published.badgeState ?? (published.ok ? "verified" : "failing");
  console.log(
    "结论  " + published.slug + "：" + published.ok + "（badgeState=" + tier + "，schema " + published.schema + "）"
  );
  console.log(
    "复算  fails=" + recomputedFails.length + " unknown=" + recomputedUnknown.length +
      "（发布版 fails=" + publishedFails.length + "）"
  );

  if (!consistent) {
    console.error("FAIL 结论与复算不一致——发布面可能落后于判定管道（先升级站点再重试）");
    process.exit(1);
  }
  if (recomputedUnknown.length > 0) {
    console.log("注意  有 " + recomputedUnknown.length + " 处无法判定（unknown 不等于通过）");
    if (!flags.has("allow-unknown")) process.exit(1);
  }
  if (published.ok) {
    console.log("PASS " + published.slug + "：结论与复算一致");
  } else {
    console.error("FAIL " + published.slug + "：站点结论为未通过（fails=" + publishedFails.length + "）");
    for (const f of published.contrast.fails) console.error("  × " + f);
    process.exit(1);
  }
};

// runtime.mjs 的 BASE 在模块顶层求值；这里经函数取，避免测试环境注入顺序问题
function BASE_OF() {
  return BASE_URL;
}
const BASE_URL = (process.env.ZTHEME_BASE ?? "http://localhost:3001").replace(/\/$/, "");

function unreachable() {
  return "站点不可达：" + BASE_URL + "（可用 ZTHEME_BASE 覆盖）";
}

/** 端点的 cssVars（{ theme, light, dark }）→ /r/check 的 light/dark 两张表（theme 并入两表）。 */
function collectVars(cssVars) {
  const theme = cssVars.theme ?? {};
  const pick = (mode) => ({ ...theme, ...(cssVars[mode] ?? {}) });
  return { light: pick("light"), dark: pick("dark") };
}
