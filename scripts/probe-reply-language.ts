#!/usr/bin/env node
/**
 * 探针：回复语言是否按「用户语言优先、界面语言兜底」走。
 *
 * 与真实链路同构：真实系统提示 + 本条动态语言规则 + 强制调工具，工具 execute 返回空对象
 * （不触发内层产值调用），停在第 2 步读回复文本。一次探针 = 1 次模型调用。
 *
 * 用法：node --conditions=react-server --import tsx scripts/probe-reply-language.ts --yes
 */
import { existsSync, readFileSync } from "node:fs";

const yes = process.argv.includes("--yes");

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

const CASES = [
  { prompt: "@[modern-minimal]", uiLocale: "zh-CN" as const, expect: "CJK（用户消息无语言 → 界面中文兜底）" },
  { prompt: "make it warmer and softer", uiLocale: "zh-CN" as const, expect: "英文（用户输入是英文，界面中文不覆盖）" },
];

const hasCJK = (t: string) => /[\u4e00-\u9fff]/.test(t);
const hasLatin = (t: string) => /[A-Za-z]{3,}/.test(t);

async function main(): Promise<void> {
  if (!yes) {
    console.log("[probe-reply] 会调用模型 " + CASES.length + " 次（计费）。确认后加 --yes。");
    return;
  }
  loadDotEnv();
  const { generateText } = await import("ai");
  const { getMyProvider, baseProviderOptions } = await import("../lib/ai/providers");
  const { GENERATE_THEME_SYSTEM } = await import("../lib/ai/prompts");
  const { formatReplyLanguageRule, pickReplyLanguage } = await import("../utils/ai/reply-language");

  for (const c of CASES) {
    const rule = formatReplyLanguageRule(pickReplyLanguage(c.prompt, c.uiLocale));
    const started = Date.now();
    try {
      const result = await generateText({
        model: getMyProvider().languageModel("base"),
        providerOptions: baseProviderOptions,
        // 不挂工具：这一支探针只测「语言规则」，挂上工具会变成测工具调用
        instructions: [GENERATE_THEME_SYSTEM, rule].join("\n\n"),
        prompt: c.prompt,
      } as never);
      const text = String(result.text ?? "").replace(/<tool_result[\s\S]*$/i, "").trim();
      // 只判开头一句：模型可能在后面夹带令牌名或英文/中文混排，那不是语言选择问题
      const opening = text.slice(0, 40);
      const okZh = c.expect.startsWith("CJK") ? hasCJK(opening) : true;
      const okEn = c.expect.startsWith("英文") ? hasLatin(opening) && !hasCJK(opening) : true;
      console.log((okZh && okEn ? "√ " : "× ") + Math.round((Date.now() - started) / 1000) + "s  " + c.expect);
      console.log("   reply: " + text.replace(/\s+/g, " ").slice(0, 120));
    } catch (e) {
      console.log("× 调用失败：" + String((e as Error).message).slice(0, 200));
    }
  }
}

main().catch((e) => {
  console.error("[probe-reply] 致命错误：" + String((e as Error).message).slice(0, 200));
  process.exit(1);
});
