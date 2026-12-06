import { existsSync, readFileSync } from "node:fs";

import {
  LOCK_FILE,
  argv,
  die,
  digestOf,
  expandCssTargets,
  failWith,
  flags,
  getChecks,
  getJson,
  isValidSlug,
  parseCssVars,
  positionals,
  postCheck,
} from "../runtime.mjs";

export const checkTheme = async () => {
  const strict = flags.has("strict");
  const fileAt = argv.indexOf("--file");
  const isFile = fileAt >= 0;
  const target = isFile ? argv[fileAt + 1] : positionals[0];

  // --lock：本地 CSS 与锁文件 / 站点当前主题比对，报漂移。
  // 无参数时只比对锁文件与站点当前主题，所以这里不要求 target。
  const lockAt = argv.indexOf("--lock");
  if (!target && lockAt < 0) die("缺少参数：ztheme check <slug> 或 ztheme check --file globals.css [或目录]");
  if (lockAt >= 0) {
    const maybe = argv[lockAt + 1];
    const lockPath = maybe && !maybe.startsWith("--") ? maybe : LOCK_FILE;
    if (!existsSync(lockPath)) die("找不到锁文件：" + lockPath + "（先跑 ztheme init <slug>）");
    const lock = JSON.parse(readFileSync(lockPath, "utf8"));
    let drift = 0;

    if (isFile && target) {
      const files = expandCssTargets(target);
      if (!files.length) die("在 " + target + " 下没找到 .css 文件");

      for (const file of files) {
        const vars = parseCssVars(readFileSync(file, "utf8"));
        const verdict = await postCheck(vars, lock.assertions);
        const thenFails = new Set(lock.result?.fails ?? []);
        const thenUnknown = new Set(lock.result?.unknown ?? []);
        const prefix = files.length > 1 ? file + "：" : "";
        console.log(
          prefix + "锁定结果：建议修 " + thenFails.size + " / 无法判定 " + thenUnknown.size +
            "；当前文件：建议修 " + verdict.fails.length + " / 无法判定 " + verdict.unknown.length
        );

        // 按集合比较而不是条数：修好 A、弄坏 B 时条数不变，但仍然是漂移
        const newFails = verdict.fails.filter((item) => !thenFails.has(item));
        if (newFails.length) {
          console.log(prefix + "漂移：当前文件新增 " + newFails.length + " 处对比度问题");
          for (const f of newFails) console.log("  × " + f);
          drift += 1;
        }

        // unknown 增加同样不是「无漂移」：无法判定不等于通过
        const newUnknown = verdict.unknown.filter((item) => !thenUnknown.has(item));
        if (newUnknown.length) {
          console.log(prefix + "漂移：当前文件新增 " + newUnknown.length + " 处无法判定");
          for (const u of newUnknown) console.log("  ? " + u);
          drift += 1;
        }

        // 规则断言回归：锁文件里记录的失败之外又出现新的失败
        const thenAssertionFails = new Set(lock.result?.assertionFails ?? []);
        const newAssertionFails = (verdict.assertionResults ?? []).filter(
          (result) => !result.ok && !thenAssertionFails.has(result.about)
        );
        if (newAssertionFails.length) {
          console.log(prefix + "漂移：规则断言新增 " + newAssertionFails.length + " 条失败");
          for (const item of newAssertionFails) console.log("  × " + item.about + " —— " + item.detail);
          drift += 1;
        }

        if (verdict.cjk === undefined) {
          console.log(prefix + "漂移：站点未返回 CJK 判定（站点版本过旧），不能当成通过");
          drift += 1;
        } else if (verdict.cjk.declared && !verdict.cjk.ok) {
          const bad = verdict.cjk.checks.filter((check) => !check.ok);
          console.log(prefix + "漂移：本地 CSS 的 CJK 回退不满足 " + bad.length + " 条");
          for (const b of bad) console.log("  × " + b.detail);
          drift += 1;
        }
      }
    }

    const site = await getJson("/r/themes/" + lock.slug);
    const siteDigest = digestOf(site.cssVars);
    if (siteDigest !== lock.themeDigest) {
      console.log("漂移：站点上的 " + lock.slug + " 已更新（锁定 " + lock.themeDigest + "，当前 " + siteDigest + "）");
      console.log("  跟随更新：重跑 ztheme init " + lock.slug + "；保持现状：忽略此提示");
      drift += 1;
    }

    if (!drift) console.log("无漂移：主题与锁定版本一致");
    if (strict && drift) process.exit(1);
    return;
  }


  // 契约（阈值与配对）仍从站点读，CLI 不持有第二份
  if (!isFile && target && !isValidSlug(target)) {
    failWith("slug 非法：" + target + "（只允许小写字母、数字与连字符）", 2);
  }

  // --rules [slug]：把这些主题的规则断言一并交给站点判定（批次 D）
  const rulesAt = argv.indexOf("--rules");
  const rulesValue = rulesAt >= 0 ? argv[rulesAt + 1] : undefined;
  const explicitRulesSlug =
    rulesValue && !rulesValue.startsWith("--") ? rulesValue : undefined;
  let assertions = null;
  if (rulesAt >= 0) {
    // --file 场景下 positionals[0] 是 CSS 路径，不能拿它当 slug 去请求规则。
    const slugForRules = explicitRulesSlug ?? (isFile ? undefined : positionals[0]);
    if (!slugForRules) {
      failWith("--rules 需要一个显式 slug：ztheme check --file x.css --rules modern-minimal", 2);
    }
    if (!isValidSlug(slugForRules)) failWith("--rules 的 slug 非法：" + slugForRules, 2);
    const rulesRes = await getJson("/r/themes/" + slugForRules + "/rules");
    assertions = rulesRes.assertions;
    if (!Array.isArray(assertions) || !assertions.length) die("该主题没有返回 assertions（站点版本过旧？）");
    console.log("规则断言：" + assertions.length + " 条（来自 " + slugForRules + "）");
  }

  // --a11y [slug]：把真机审计结果打出来。它是独立来源，不参与对比度判定；
  // 但「没跑过」不能说成「达标」，--strict 下两者都算失败。
  const a11yAt = argv.indexOf("--a11y");
  if (a11yAt >= 0) {
    const next = argv[a11yAt + 1];
    const explicitA11ySlug = next && !next.startsWith("--") ? next : undefined;
    const slugForA11y = explicitA11ySlug ?? (isFile ? undefined : positionals[0]);
    if (!slugForA11y) {
      failWith("--a11y 需要一个显式 slug：ztheme check --a11y modern-minimal", 2);
    }
    if (!isValidSlug(slugForA11y)) failWith("--a11y 的 slug 非法：" + slugForA11y, 2);
    const rulesRes = await getJson("/r/themes/" + slugForA11y + "/rules");
    const a11y = rulesRes.a11y;
    if (!a11y || typeof a11y !== "object") {
      die("站点没有返回 a11y（版本过旧？）——升级站点后再试");
    }
    if (!a11y.audited) {
      console.log("真机审计：这套主题还没跑过（未审计，不能当成通过）");
      if (strict) process.exitCode = 1;
    } else {
      const light = a11y.light?.nodes ?? "—";
      const dark = a11y.dark?.nodes ?? "—";
      console.log(
        "真机审计：亮色 " + light + " / 暗色 " + dark + " 个违规节点（生成于 " +
          String(a11y.generatedAt ?? "").slice(0, 10) + "）"
      );
      if (strict && (a11y.nodes ?? 0) > 0) process.exitCode = 1;
    }
  }

  // 契约（阈值与配对）仍从站点读，CLI 不持有第二份。
  // 放在参数校验之后：--rules/--a11y 缺 slug 时应在联网前就以 2 退出。
  const checks = await getChecks();

  // --file 支持目录：一次 CI 跑完整个项目
  let targets;
  if (isFile) {
    if (!existsSync(target)) die("文件不存在：" + target);
    targets = expandCssTargets(target);
    if (!targets.length) die("在 " + target + " 下没找到 .css 文件");
  } else {
    targets = [null]; // null = 用站点上的预设 slug
  }

  let totalFails = 0;
  let totalUnknown = 0;
  let totalCjk = 0;
  let totalSkipped = 0;
  let cjkUnsupported = false;

  for (const file of targets) {
    let vars;
    const label = file ?? target;
    if (file) {
      vars = parseCssVars(readFileSync(file, "utf8"));
      if (!Object.keys(vars.light).length && !Object.keys(vars.dark).length) {
        console.log(label + "：跳过（没有 :root / .dark 的 CSS 变量）");
        totalSkipped += 1;
        continue;
      }
    } else {
      const item = await getJson("/r/themes/" + target);
      vars = { light: item.cssVars?.light ?? {}, dark: item.cssVars?.dark ?? {} };
      const lk = Object.keys(vars.light).sort(), dk = Object.keys(vars.dark).sort();
      const missing = lk.filter((k) => !dk.includes(k));
      console.log(target + "：" + (missing.length ? "dark 缺 " + missing.length + " 个键" : "亮暗键集一致"));
    }

    const { fails, warns, unknown, assertionResults, cjk } = await postCheck(vars, assertions);

    // 每个模式都必须至少出现一组契约配对；否则「一组都没验」会被当成 0 条通过
    const missingPairModes = [];
    for (const mode of ["light", "dark"]) {
      const hasAnyPair = checks.pairs.some(
        ([fg, bg]) => fg in vars[mode] || bg in vars[mode]
      );
      if (!hasAnyPair) {
        console.log(label + "：" + mode + " 没有任何契约配对令牌，无法判定");
        missingPairModes.push(mode);
        totalUnknown += 1;
      }
    }

    console.log(label + "：检查 " + checks.pairs.length + " 组配对（站点契约）");
    if (fails.length) {
      console.log("建议修 " + fails.length + " 条：");
      for (const f of fails) console.log("  × " + f);
    }
    if (warns.length) {
      console.log("边界 " + warns.length + " 条（多数场景可接受）：");
      for (const w of warns) console.log("  · " + w);
    }
    if (unknown.length) {
      // 无法判定 ≠ 达标：0.0.2 把这些静默跳过后打印「全部达标」，是最危险的那种假绿
      console.log("无法判定 " + unknown.length + " 条（不算达标，请改用可解析的颜色写法）：");
      for (const u of unknown) console.log("  ? " + u);
    }
    if (cjk === undefined && !cjkUnsupported) {
      // 旧站点没有 cjk 字段。说出来，别让「没判」看起来像「通过」。
      cjkUnsupported = true;
      console.log("CJK 判定：站点未返回（站点版本过旧？），本次跳过，不能当成通过");
    }
    if (cjk?.declared) {
      const bad = cjk.checks.filter((check) => !check.ok);
      if (bad.length) {
        console.log(
          "CJK 回退不满足 " + bad.length + " 条（声明了字体令牌就必须带同类中文回退）："
        );
        for (const b of bad) console.log("  × " + b.detail);
        totalCjk += bad.length;
      } else {
        console.log("CJK 回退：" + cjk.checks.length + " 条已就绪");
      }
    }
    if (assertionResults) {
      const bad = assertionResults.filter((r) => !r.ok);
      if (bad.length) {
        console.log("规则断言不满足 " + bad.length + " 条：");
        for (const b of bad) console.log("  × " + b.about + " —— " + b.detail);
      } else {
        console.log("规则断言 " + assertionResults.length + " 条全部满足");
      }
      totalFails += bad.length;
    } else if (assertions) {
      // 请求了 --rules，但站点没回 assertionResults：不能当成「没有失败」。
      console.log("规则断言：站点未返回 assertionResults（版本过旧？），本次不能当成通过");
      totalUnknown += 1;
    }
    if (
      !fails.length &&
      !warns.length &&
      !unknown.length &&
      !assertions &&
      missingPairModes.length === 0
    ) {
      console.log("对比度全部达标");
    }
    totalFails += fails.length;
    totalUnknown += unknown.length;
  }

  if (targets.length > 1 || totalSkipped) {
    console.log(
      "合计：" + targets.length + " 个文件，建议修 " + totalFails +
        " / 无法判定 " + totalUnknown +
        (totalCjk ? " / CJK 未就绪 " + totalCjk : "") +
        (totalSkipped ? " / 跳过 " + totalSkipped : "")
    );
  }
  // --strict：不达标、无法判定、CJK 未判定、被跳过的文件都算失败
  if (strict && (totalFails || totalUnknown || totalCjk || totalSkipped || cjkUnsupported)) {
    process.exit(1);
  }
};
