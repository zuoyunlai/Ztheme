import type { Locale } from "@/i18n/config";

/**
 * 回复语言：用户消息语言优先，界面语言兜底。
 *
 * 为什么需要它：模型原本只被告知「Match user's exact language」，而界面语言（cookie ztheme-locale）
 * 从来没进过请求。于是「@modern-minimal darker」「🔆 再暗点」这类语言特征弱的输入全靠模型猜，
 * 容易和界面不一致。这里把判断显式化、可测：能判出语言就跟随用户，判不出才用界面语言。
 */

export type TextLanguage = "zh" | "en" | "unknown";
export type ReplyLanguageSource = "user" | "ui";

export type ReplyLanguageDecision = {
  /** 判断依据：用户消息本身，还是界面语言兜底 */
  source: ReplyLanguageSource;
  /** 最终应使用的语言 */
  language: TextLanguage;
  /** 界面语言原值，仅用于拼提示 */
  uiLocale: Locale;
};

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
const LATIN_WORD = /[A-Za-z]{3,}/;

/** 去掉 @引用、十六进制色值、URL、数字与 emoji 后再判语言。 */
function stripNonLanguage(text: string): string {
  return text
    .replace(/@\[[^\]]*\]/g, " ")
    // 提及标签可能是中文（如 @当前主题），用 Unicode 字母类而不是 \w，否则整串会漏掉
    .replace(/@[\p{L}\p{N}_.-]+/gu, " ")
    .replace(/#[0-9a-fA-F]{3,8}\b/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\b\d+(?:\.\d+)?\b/g, " ")
    .replace(/[\p{Extended_Pictographic}]/gu, " ");
}

export function detectTextLanguage(text: string): TextLanguage {
  const cleaned = stripNonLanguage(text ?? "");
  if (CJK.test(cleaned)) return "zh";
  if (LATIN_WORD.test(cleaned)) return "en";
  return "unknown";
}

export function pickReplyLanguage(userText: string, uiLocale: Locale): ReplyLanguageDecision {
  const detected = detectTextLanguage(userText);
  if (detected !== "unknown") return { source: "user", language: detected, uiLocale };
  // 界面语言只有 zh-CN 与 en 两档；其它值按中文兜底（与 DEFAULT_LOCALE 一致）
  return { source: "ui", language: uiLocale === "en" ? "en" : "zh", uiLocale };
}

const LABEL: Record<TextLanguage, string> = { zh: "Chinese", en: "English", unknown: "the UI language" };

/** 拼成一条可粘贴进 instructions 的规则。 */
export function formatReplyLanguageRule(decision: ReplyLanguageDecision): string {
  const label = LABEL[decision.language];
  if (decision.source === "user") {
    return "- Reply language: " + label + " (the user's message is clearly in it). Keep this even if the UI locale differs.";
  }
  return (
    "- Reply language: " + label + " (the user's message has no clear language, so fall back to the UI locale " +
    decision.uiLocale + ")."
  );
}
