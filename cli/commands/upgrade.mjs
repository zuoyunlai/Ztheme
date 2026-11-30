import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { toCss } from "../css.mjs";
import {
  BASE,
  LOCK_FILE,
  digestOf,
  failWith,
  flags,
  getJson,
  getJsonOptional,
  parseCssVars,
  postCheck,
  valueOf,
} from "../runtime.mjs";
import { contrastImpact, diffTokens, localDrift, summarizeChanges } from "../upgrade.mjs";

export const upgradeTheme = async () => {
  const doCheck = flags.has("check");
  const doPr = flags.has("pr");
  if (!doCheck && !doPr) failWith("用法：ztheme upgrade --check 或 upgrade --pr [--write]", 2);
  if (doCheck && doPr) failWith("--check 与 --pr 只能选一个", 2);

  const lockPath = valueOf("lock") ?? LOCK_FILE;
  if (!existsSync(lockPath)) {
    failWith("找不到锁文件：" + lockPath + "（先跑 ztheme init <slug>）", 2);
  }

  let lock;
  try {
    lock = JSON.parse(readFileSync(lockPath, "utf8"));
  } catch (error) {
    failWith("无法解析锁文件 " + lockPath + "：" + (error?.message ?? error), 2);
  }
  if (!lock?.slug) failWith("锁文件缺少 slug：" + lockPath, 2);

  const site = await getJson("/r/themes/" + lock.slug);
  const siteVars = site.cssVars ?? {};
  const siteDigest = digestOf(siteVars);

  if (siteDigest === lock.themeDigest) {
    console.log(
      doPr
        ? `无漂移，不需要升级：站点上的 ${lock.slug} 与锁定版本一致（digest ${siteDigest}）`
        : `无漂移：站点上的 ${lock.slug} 与锁定版本一致（digest ${siteDigest}）`
    );
    return;
  }

  console.log(
    `漂移：站点上的 ${lock.slug} 已更新（锁定 ${lock.themeDigest}，当前 ${siteDigest}）`
  );

  let now = null;
  if (!lock.tokens) {
    // 旧锁文件只存 digest，逐项 diff 需要令牌快照；不拿 digest 反推，也不假装能比
    console.log(
      `  锁文件里没有令牌快照（旧格式），无法逐项列出改动；重跑 ztheme init ${lock.slug} 可升级锁格式。`
    );
    if (doPr) {
      failWith("没有令牌快照就无法生成升级分支；先重跑 ztheme init " + lock.slug, 2);
    }
  } else {
    const variables = { light: siteVars.light ?? {}, dark: siteVars.dark ?? {} };
    const changes = diffTokens(lock.tokens, variables);
    const summary = summarizeChanges(changes);
    console.log(
      `  令牌变化：新增 ${summary.added} / 删除 ${summary.removed} / 修改 ${summary.changed}`
    );
    for (const change of changes) {
      console.log(
        `  · ${change.mode} --${change.token}：${change.before ?? "—"} → ${change.after ?? "—"}`
      );
    }

    // 影响必须按「锁定时的断言」重判当前站点，而不是拿新主题自己跟自己比
    now = await postCheck(variables, lock.assertions ?? []);
    const impact = contrastImpact(lock.result ?? {}, now);
    console.log(
      `  对比度影响：新增问题 ${impact.newFails.length}、修复 ${impact.resolvedFails.length}、新增无法判定 ${impact.newUnknown.length}`
    );
    for (const item of impact.newFails) console.log("    × " + item);
    for (const item of impact.resolvedFails) console.log("    ✓ " + item);
    for (const item of impact.newUnknown) console.log("    ? " + item);
  }

  if (doCheck) {
    console.log(`  跟随更新：重跑 ztheme init ${lock.slug}；保持现状：忽略此提示。`);
    if (flags.has("strict")) process.exit(1);
    return;
  }

  // ---- upgrade --pr ----
  const cssFile = valueOf("file") ?? join("ztheme", lock.slug + ".css");
  if (!existsSync(cssFile)) {
    failWith("找不到生成的主题 CSS：" + cssFile + "（先跑 ztheme init " + lock.slug + "）", 2);
  }

  const localVars = parseCssVars(readFileSync(cssFile, "utf8"));
  const drift = localDrift(localVars, lock.tokens);
  if (drift.length && !flags.has("force")) {
    console.log(`本地 CSS 与锁定令牌不一致（${drift.length} 处），可能手改过：`);
    for (const item of drift.slice(0, 10)) {
      console.log(
        `  · ${item.mode} --${item.token}：本地 ${item.local ?? "—"}，锁定 ${item.locked ?? "—"}`
      );
    }
    if (drift.length > 10) console.log(`  · …共 ${drift.length} 处`);
    failWith("拒绝覆盖本地修改；确认要按站点当前版本重写，请加 --force", 2);
  }
  if (drift.length) {
    console.log(`已加 --force：本地修改将被站点当前版本覆盖（${drift.length} 处）`);
  }

  const branch = "ztheme/upgrade-" + lock.slug;
  if (!flags.has("write")) {
    console.log(
      `[dry-run] 将重写 ${cssFile}、更新 ${lockPath}，并创建分支 ${branch}；加 --write 执行。`
    );
    return;
  }

  let status = "";
  try {
    status = execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" });
  } catch {
    failWith("当前目录不是 git 仓库：upgrade --pr --write 需要 git", 2);
  }
  if (status.trim()) {
    failWith("工作区不干净：先提交或暂存现有改动，再跑 upgrade --pr --write", 2);
  }

  try {
    execFileSync("git", ["switch", "-c", branch], { encoding: "utf8", stdio: "pipe" });
  } catch {
    failWith("创建分支失败：" + branch + "（可能已存在或工作区受限）", 2);
  }

  const rulesRes = await getJsonOptional("/r/themes/" + lock.slug + "/rules");
  const siteVerified = rulesRes?.verified ?? null;
  const nextLock = {
    ...lock,
    tokens: { light: siteVars.light ?? {}, dark: siteVars.dark ?? {} },
    themeDigest: siteDigest,
    lockedAt: new Date().toISOString(),
    result: {
      fails: now.fails,
      warns: now.warns,
      unknown: now.unknown,
      assertionFails: (now.assertionResults ?? []).filter((r) => !r.ok).map((r) => r.about),
    },
    ...(siteVerified
      ? { verifiedOk: !!siteVerified.ok, verifiedAt: new Date().toISOString() }
      : {}),
  };

  writeFileSync(cssFile, toCss(lock.slug, site, BASE));
  writeFileSync(lockPath, JSON.stringify(nextLock, null, 2) + "\n");
  execFileSync("git", ["add", cssFile, lockPath], { encoding: "utf8" });
  execFileSync(
    "git",
    [
      "commit",
      "-m",
      "chore(ztheme): 升级 " +
        lock.slug +
        "（" +
        String(lock.themeDigest).slice(0, 8) +
        " → " +
        siteDigest.slice(0, 8) +
        "）",
    ],
    { encoding: "utf8", stdio: "pipe" }
  );
  console.log(
    `已创建分支 ${branch} 并提交。下一步：git push -u origin ${branch}，然后开 PR 人审。`
  );
};
