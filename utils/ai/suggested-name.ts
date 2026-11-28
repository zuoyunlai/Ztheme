/**
 * 「AI 建议的主题名」清洗。
 *
 * 方案 A：不动主题输出 schema，只让模型在调用 generateTheme 时顺带给一个 suggestedName，
 * 存进消息 metadata，保存对话框拿它预填。名字最终由用户确认，所以这里只做保守处理：
 * 去引号书名号、压空白、限长，不符合就丢弃（返回 undefined），绝不编一个。
 */
const WRAPPERS = /^[\s"'\u201c\u201d\u2018\u2019\u300c\u300d\u300e\u300f\u300a\u300b\u3010\u3011]+|[\s"'\u201c\u201d\u2018\u2019\u300c\u300d\u300e\u300f\u300a\u300b\u3010\u3011]+$/g;

export const SUGGESTED_NAME_MAX = 16;

export function sanitizeSuggestedName(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw.replace(/\s+/g, " ").replace(WRAPPERS, "").trim();
  if (!cleaned) return undefined;
  if (cleaned.length < 2 || cleaned.length > SUGGESTED_NAME_MAX) return undefined;
  // 带句读或换行说明它不是名字，是一句话
  if (/[。！？；，、\n]/.test(cleaned)) return undefined;
  return cleaned;
}
