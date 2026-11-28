#!/usr/bin/env node
/**
 * 在线抽样（可选，会产生模型调用）。
 *
 * 离线评测（scripts/eval-ai-themes.ts）判的是**已保存的样本**；这里负责产出新样本。
 * 默认不跑：必须显式 --yes 才会真的调用模型。
 *
 * 采样点选的是「内层产值调用」而不是外层规划调用：
 * app/api/generate-theme 的流程是「外层模型决定调工具 → 工具内部再调一次模型产出 JSON」，
 * 而工具内部的 streamText/streamObject 只收到 messages，**不读 instructions**。
 * 也就是说颜色实际由内层那次调用决定，评测必须盯它。
 *
 * 用法：
 *   node --conditions=react-server --import tsx scripts/eval-ai-live.ts --yes --limit 1
 *   node --conditions=react-server --import tsx scripts/eval-ai-live.ts --yes            # 全部用例
 *   node --conditions=react-server --import tsx scripts/eval-ai-live.ts --yes --case coffee-warm
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { gradeTheme, loadCases, type Styles } from "./lib/ai-eval";

const OUT_DIR = join(".tmp", "ai-live");
const args = process.argv.slice(2);
const yes = args.includes("--yes");
const regrade = args.includes("--regrade");
const keepFailures = args.includes("--keep-failures");
const strict = args.includes("--strict");
const limitIdx = args.indexOf("--limit");
const limit = limitIdx >= 0 ? Number(args[limitIdx + 1]) : Number.POSITIVE_INFINITY;
const caseIdx = args.indexOf("--case");
const only = caseIdx >= 0 ? args[caseIdx + 1] : null;

/** Next 会自动加载 .env.local；独立脚本不会，这里只补齐缺失的键。 */
function loadDotEnv(): void {
  for (const file of [".env.local", ".env"]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!m) continue;
      const value = m[2].trim().replace(/^["']|["']$/g, "");
      if (process.env[m[1]] === undefined) process.env[m[1]] = value;
    }
  }
}

const KNOWN_BAD = join("tests", "fixtures", "ai-themes", "known-bad");

/**
 * 把真实失败样本收进 known-bad，并同步清单。
 *
 * 为什么值得做：手工构造的负向样本只能证明「评测会红」，真实样本能证明
 * 「模型真的会这样错」。清单由脚本维护，但只追加、不改已有条目。
 */
function keepFailure(id: string, styles: Styles, failedChecks: string[]): void {
  mkdirSync(KNOWN_BAD, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 16);
  const file = id + "-" + stamp + ".json";
  writeFileSync(join(KNOWN_BAD, file), JSON.stringify(styles, null, 2) + "\n");

  const indexPath = join(KNOWN_BAD, "index.json");
  let doc: { $comment?: string; cases?: unknown[] } = { cases: [] };
  if (existsSync(indexPath)) {
    try {
      doc = JSON.parse(readFileSync(indexPath, "utf8"));
    } catch {
      doc = { cases: [] };
    }
  }
  const entries = Array.isArray(doc.cases) ? doc.cases : [];
  entries.push({ file, case: id, expectFail: failedChecks, capturedAt: new Date().toISOString().slice(0, 10) });
  writeFileSync(indexPath, JSON.stringify({ $comment: doc.$comment, cases: entries }, null, 2) + "\n");
  console.log("    已收进 known-bad：" + join(KNOWN_BAD, file));
}

async function main(): Promise<void> {
  const cases = loadCases(join("data", "ai-eval-cases.json")).filter((c) => !only || c.id === only).slice(0, limit);

  // 只重判已保存的样本：改了用例期望后用来复判，不花模型调用
  if (regrade) {
    let bad = 0;
    for (const c of cases) {
      const file = join(OUT_DIR, c.id + ".json");
      if (!existsSync(file)) {
        console.log("· " + c.id + " 没有样本，跳过");
        continue;
      }
      const styles = JSON.parse(readFileSync(file, "utf8")) as Styles;
      const failed = gradeTheme(styles, c.expect).filter((x) => !x.ok);
      if (failed.length) bad += 1;
      console.log((failed.length ? "× " : "√ ") + c.id + (failed.length ? "：" + failed.map((x) => x.name + "(" + x.detail + ")").join("；") : ""));
    }
    console.log("[live-eval] 重判完成，失败 " + bad + " 条");
    if (strict && bad) process.exit(1);
    return;
  }

  if (!yes) {
    console.log("[live-eval] 本次会调用模型 " + cases.length + " 次（计费）。确认后加 --yes 再跑。");
    console.log("  用例：" + cases.map((c) => c.id).join("、"));
    return;
  }
  if (!cases.length) {
    console.error("[live-eval] 没有匹配的用例");
    process.exit(1);
  }

  loadDotEnv();
  // providers.ts 带 server-only，纯 Node 下需要 react-server 条件（见文件头用法）
  const { THEME_GENERATION_TOOLS } = await import("../lib/ai/generate-theme/tools");
  // 与生产同一条路径：先检索候选，再把候选与约束作为 brief 交给内层调用
  const { buildGenerationBrief, buildShortlist } = await import("../lib/ai/shortlist");

  mkdirSync(OUT_DIR, { recursive: true });
  const writer = { write: () => {} } as never;
  let failed = 0;

  for (const c of cases) {
    const started = Date.now();
    try {
      const messages = [{ role: "user", parts: [{ type: "text", text: c.prompt }] }];
      const picked = buildShortlist(messages);
      const brief = buildGenerationBrief(messages);
      // 直接调用工具 execute：它内部会按 provider 走 streamObject 或「JSON Schema 提示 + 流式解析」
      const styles = (await THEME_GENERATION_TOOLS.generateTheme.execute!(
        {},
        {
          messages: [{ role: "user", content: c.prompt }],
          toolCallId: "live-" + c.id,
          context: { writer, brief },
        } as never
      )) as Styles;

      writeFileSync(join(OUT_DIR, c.id + ".json"), JSON.stringify(styles, null, 2) + "\n");
      const checks = gradeTheme(styles, c.expect);
      const bad = checks.filter((x) => !x.ok);
      if (bad.length) failed += 1;
      console.log(
        (bad.length ? "× " : "√ ") + c.id + "  " + Math.round((Date.now() - started) / 1000) + "s  " +
          checks.length + " 项检查  候选：" + (picked.map((p) => p.slug).join("/") || "无")
      );
      for (const x of bad) console.log("    × " + x.name + "：" + x.detail);
      if (bad.length) {
        console.log("    样本：" + join(OUT_DIR, c.id + ".json"));
        if (keepFailures) keepFailure(c.id, styles, bad.map((x) => x.name));
      }
    } catch (e) {
      failed += 1;
      console.error("× " + c.id + " 调用失败：" + String((e as Error).message).slice(0, 300));
    }
  }

  console.log("[live-eval] 完成 " + cases.length + " 条，失败 " + failed + " 条；样本在 " + OUT_DIR);
  if (strict && failed) process.exit(1);
}

main().catch((e) => {
  console.error("[live-eval] 致命错误：" + String((e as Error).message).slice(0, 400));
  process.exit(1);
});
