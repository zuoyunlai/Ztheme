#!/usr/bin/env node
/**
 * 在线抽样（可选，会产生模型调用）。
 *
 * 离线评测（scripts/eval-ai-themes.ts）判的是**已保存的样本**；这里负责产出新样本。
 * 默认不跑：必须显式 --yes 才会真的调用模型。
 *
 * 采样点选的是「内层产值调用」而不是外层规划调用：
 * app/api/generate-theme 的流程是「外层模型决定调工具 → 工具内部再调一次模型产出 JSON」，
 * 而工具内部的 streamText/streamObject 只收到 messages 与自己的 system，**不读外层 instructions**。
 * 颜色实际由内层那次调用决定，所以评测必须盯它。
 *
 * 用法：
 *   npm run eval:ai-live -- --yes                      # 全部用例各 1 次
 *   npm run eval:ai-live -- --yes --rounds 5            # 5 轮，输出逐用例通过率与失败项分布
 *   npm run eval:ai-live -- --yes --case coffee-warm    # 只跑一条
 *   npm run eval:ai-live -- --yes --keep-failures       # 失败样本收进 known-bad
 *   npm run eval:ai-live -- --regrade                   # 只重判已存样本，不花钱
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { gradeTheme, loadCases, type Styles } from "./lib/ai-eval";

const OUT_DIR = join(".tmp", "ai-live");
const KNOWN_BAD = join("tests", "fixtures", "ai-themes", "known-bad");

const args = process.argv.slice(2);
const yes = args.includes("--yes");
const regrade = args.includes("--regrade");
const keepFailures = args.includes("--keep-failures");
const strict = args.includes("--strict");
const limitIdx = args.indexOf("--limit");
const limit = limitIdx >= 0 ? Number(args[limitIdx + 1]) : Number.POSITIVE_INFINITY;
const caseIdx = args.indexOf("--case");
const only = caseIdx >= 0 ? args[caseIdx + 1] : null;
const roundsIdx = args.indexOf("--rounds");
const rounds = Math.max(1, roundsIdx >= 0 ? Number(args[roundsIdx + 1]) || 1 : 1);

/** Next 会自动加载 .env.local；独立脚本不会，这里只补齐缺失的键。 */
function loadDotEnv(): void {
  for (const file of [".env.local", ".env"]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!m) continue;
      const key = m[1];
      const rawValue = m[2];
      if (!key || rawValue === undefined) continue;
      const value = rawValue.trim().replace(/^["']|["']$/g, "");
      if (process.env[key] === undefined) process.env[key] = value;
    }
  }
}

type CaseStat = { pass: number; fail: number; checks: Map<string, { count: number; samples: string[] }> };

/**
 * 把真实失败样本收进 known-bad，并同步清单。
 *
 * 为什么值得做：手工构造的负向样本只能证明「评测会红」，真实样本能证明
 * 「模型真的会这样错」。清单由脚本维护，只追加、不改已有条目。
 */
function keepFailure(id: string, styles: Styles, failed: { name: string; detail: string }[]): void {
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
  entries.push({
    file,
    case: id,
    expectFail: failed.map((f) => f.name),
    capturedAt: new Date().toISOString().slice(0, 10),
    note: failed.map((f) => f.name + "：" + f.detail).join("；"),
  });
  writeFileSync(indexPath, JSON.stringify({ $comment: doc.$comment, cases: entries }, null, 2) + "\n");
  console.log("    已收进 known-bad：" + join(KNOWN_BAD, file));
}

function printAggregate(stats: Map<string, CaseStat>, totalRounds: number): void {
  const rows: string[] = [];
  let pass = 0;
  let all = 0;
  const checkTotals = new Map<string, number>();
  for (const [id, s] of stats) {
    pass += s.pass;
    all += s.pass + s.fail;
    const detail = [...s.checks.entries()]
      .map(([name, v]) => name + "×" + v.count + "（" + v.samples.slice(0, 3).join(" / ") + "）")
      .join("；");
    rows.push(id.padEnd(20) + String(s.pass + "/" + (s.pass + s.fail)).padEnd(6) + (detail || "-"));
    for (const [name, v] of s.checks) checkTotals.set(name, (checkTotals.get(name) ?? 0) + v.count);
  }
  console.log("");
  console.log("[live-eval] " + totalRounds + " 轮 × " + stats.size + " 条 = " + all + " 个产出，通过 " + pass + "/" + all +
    "（" + (all ? Math.round((100 * pass) / all) : 0) + "%）");
  console.log("用例                 通过   失败项");
  for (const r of rows) console.log("  " + r);
  if (checkTotals.size) {
    console.log("失败检查分布：" + [...checkTotals.entries()].map(([k, v]) => k + "×" + v).join("、"));
  }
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
    console.log("[live-eval] 本次会调用模型 " + cases.length * rounds + " 次（计费）。确认后加 --yes 再跑。");
    console.log("  用例：" + cases.map((c) => c.id).join("、") + "  ×" + rounds + " 轮");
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
  const stats = new Map<string, CaseStat>();
  for (const c of cases) stats.set(c.id, { pass: 0, fail: 0, checks: new Map() });

  for (let r = 1; r <= rounds; r += 1) {
    let roundPass = 0;
    const started = Date.now();
    for (const c of cases) {
      const stat = stats.get(c.id)!;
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

        // 每轮单独留存：否则最后一轮会把真正的失败样本覆盖掉（本轮 editorial 的漂移就这么丢了）
        writeFileSync(join(OUT_DIR, c.id + "-r" + r + ".json"), JSON.stringify(styles, null, 2) + "\n");
        writeFileSync(join(OUT_DIR, c.id + ".json"), JSON.stringify(styles, null, 2) + "\n");
        const checks = gradeTheme(styles, c.expect);
        const bad = checks.filter((x) => !x.ok);
        if (bad.length) {
          stat.fail += 1;
          for (const x of bad) {
            const entry = stat.checks.get(x.name) ?? { count: 0, samples: [] };
            entry.count += 1;
            if (entry.samples.length < 5) entry.samples.push(x.detail);
            stat.checks.set(x.name, entry);
          }
          if (keepFailures) keepFailure(c.id, styles, bad);
        } else {
          roundPass += 1;
          stat.pass += 1;
        }
        console.log(
          (bad.length ? "× " : "√ ") + c.id + "  " + Math.round((Date.now() - started) / 1000) + "s  " +
            checks.length + " 项检查  候选：" + (picked.map((p) => p.slug).join("/") || "无") +
            (bad.length ? "  ← " + bad.map((x) => x.name).join("、") : "")
        );
      } catch (e) {
        stat.fail += 1;
        console.error("× " + c.id + " 调用失败：" + String((e as Error).message).slice(0, 300));
      }
    }
    console.log("[live-eval] 第 " + r + "/" + rounds + " 轮：" + roundPass + "/" + cases.length);
  }

  printAggregate(stats, rounds);
  writeFileSync(
    join(OUT_DIR, "stats.json"),
    JSON.stringify(
      {
        rounds,
        generatedAt: new Date().toISOString(),
        cases: [...stats.entries()].map(([id, s]) => ({
          id,
          pass: s.pass,
          fail: s.fail,
          checks: Object.fromEntries([...s.checks.entries()].map(([k, v]) => [k, v])),
        })),
      },
      null,
      2
    ) + "\n"
  );

  const failures = [...stats.values()].reduce((n, s) => n + s.fail, 0);
  if (strict && failures) process.exit(1);
}

main().catch((e) => {
  console.error("[live-eval] 致命错误：" + String((e as Error).message).slice(0, 400));
  process.exit(1);
});
