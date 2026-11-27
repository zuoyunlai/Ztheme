import type { ThemeStyles } from "@/types/theme";

/**
 * 兜底解析：模型偶尔不调用 generateTheme 工具，而是把主题 JSON 混在回复文字里
 * （典型形态：说完设计说明后直接跟 `{"light":{...},"dark":{...}}`）。
 *
 * 这里把「文字 + JSON」拆开：文字部分照常显示，JSON 部分解析成 ThemeStyles 交给卡片。
 * 只做形状判断，不做完整 schema 校验——卡片只读这些令牌，缺字段时宁愿不渲染。
 */
const JSON_START = /{\s*"light"\s*:/;

export type ExtractedThemeJson = {
  /** 去掉 JSON 之后的可见文字 */
  text: string;
  /** 解析成功且形状像主题时给出；流式过程中通常为 null */
  themeStyles: ThemeStyles | null;
};

export function extractThemeJson(raw: string): ExtractedThemeJson {
  const match = raw.match(JSON_START);
  if (!match || match.index === undefined) return { text: raw, themeStyles: null };

  const cut = match.index;
  const candidate = raw.slice(cut);
  const end = findBalancedObjectEnd(candidate);

  // JSON 还没吐完：先把这段藏起来，避免用户看到半截代码；等完整后再出卡片
  if (end < 0) {
    return { text: trimTrailingFence(raw.slice(0, cut)), themeStyles: null };
  }

  const rest = candidate.slice(end + 1).trim();
  // 代码块结束围栏本身不是内容（```json 包住 JSON 时常见）
  const trailing = /^```(?:json)?$/i.test(rest) ? "" : rest;
  const text = [trimTrailingFence(raw.slice(0, cut)), trailing]
    .filter(Boolean)
    .join("\n\n")
    .trim();

  try {
    const parsed: unknown = JSON.parse(candidate.slice(0, end + 1));
    return { text, themeStyles: isThemeStylesLike(parsed) ? (parsed as ThemeStyles) : null };
  } catch {
    return { text, themeStyles: null };
  }
}

/** 截掉 JSON 前面残留的 ```json 围栏 */
function trimTrailingFence(text: string): string {
  return text.replace(/```(?:json)?\s*$/i, "").trimEnd();
}

/** 找到第一个闭合的 JSON 对象，正确处理字符串里的括号与转义 */
function findBalancedObjectEnd(input: string): number {
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const char = input[i];

    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }

    if (char === '"') inString = true;
    else if (char === "{") depth++;
    else if (char === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }

  return -1;
}

function isThemeStylesLike(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;

  return (
    hasCoreTokens(record.light) &&
    hasCoreTokens(record.dark) &&
    typeof record.radius === "string"
  );
}

function hasCoreTokens(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;

  return (
    typeof record.background === "string" &&
    typeof record.foreground === "string" &&
    typeof record.primary === "string" &&
    typeof record.card === "string" &&
    typeof record.muted === "string"
  );
}
