#!/usr/bin/env node
/**
 * 探针：模型到底会不会在调用 generateTheme 时传 suggestedName。
 *
 * 只做一件事：用**真实的系统提示词**调一次外层模型，强制它调工具，然后看 toolCalls 里的 input。
 * 工具不带真实 execute（返回空对象），所以不会触发内层产值调用——一次探针 = 1 次模型调用。
 *
 * 用法：node --conditions=react-server --import tsx scripts/probe-suggested-name.ts --yes
 */
import { existsSync, readFileSync } from "node:fs";

const args = process.argv.slice(2);
const yes = args.includes("--yes");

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

const PROMPTS = [
  "设计一套大胆年轻的霓虹主题：电光紫为主色、酸性青柠为强调色，深色黑紫底，紧凑几何无衬线字体，柔和大圆角",
  "为我的咖啡品牌做一套主题，温暖的棕色、奶油色背景，营造舒适氛围",
];

async function main(): Promise<void> {
  if (!yes) {
    console.log("[probe] 会调用模型 " + PROMPTS.length + " 次（计费）。确认后加 --yes。");
    return;
  }
  loadDotEnv();
  const { generateText, isStepCount, tool } = await import("ai");
  const z = (await import("zod")).default;
  const { getMyProvider, baseProviderOptions } = await import("../lib/ai/providers");
  const { GENERATE_THEME_SYSTEM } = await import("../lib/ai/prompts");

  const probeTool = {
    generateTheme: tool({
      description: "Probe-only stand-in for the real generateTheme tool. Pass suggestedName when calling it.",
      inputSchema: z.object({ suggestedName: z.string().optional() }),
      // 故意不调内层模型：探针只关心 input
      execute: async () => ({ ok: true }),
    }),
  };

  for (const prompt of PROMPTS) {
    const started = Date.now();
    try {
      const result = await generateText({
        model: getMyProvider().languageModel("base"),
        providerOptions: baseProviderOptions,
        instructions: GENERATE_THEME_SYSTEM,
        prompt,
        tools: probeTool,
        toolChoice: "required",
        stopWhen: isStepCount(1),
      } as never);
      const calls = (result.toolCalls ?? []).map((c: { input?: unknown }) => c.input);
      const first = (calls[0] ?? {}) as { suggestedName?: unknown };
      const raw = typeof first.suggestedName;
      console.log(
        (raw === "string" && String(first.suggestedName).trim() ? "√ " : "× ") +
          Math.round((Date.now() - started) / 1000) + "s  " +
          "suggestedName=" + JSON.stringify(first.suggestedName ?? null) +
          "  keys=" + JSON.stringify(Object.keys(first))
      );
      console.log("   prompt: " + prompt.slice(0, 40));
    } catch (e) {
      console.log("× 调用失败：" + String((e as Error).message).slice(0, 300));
    }
  }
}

main().catch((e) => {
  console.error("[probe] 致命错误：" + String((e as Error).message).slice(0, 300));
  process.exit(1);
});
