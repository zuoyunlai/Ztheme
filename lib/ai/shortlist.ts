import presetIndex from "@/data/preset-index.json";

import { rankPresets, shouldBypassShortlist, type PresetIndex, type RankedPreset } from "@/utils/preset-match";

/**
 * AI 生成前的「检索前置」（切片 A）。
 *
 * 现状问题：静态系统提示把设计常识写死了，但没有给任何候选。同一句
 * 「温暖的咖啡品牌」两次生成，可能落在完全不同的色相族与圆角档位上——
 * 而「落在哪」恰好是 42 套自有预设已经积累过的知识。
 *
 * 这里只做三件事：取最后一条用户文本、判定要不要检索、把候选格式化成提示块。
 * 候选是**起点**，不是约束：模型仍可用工具改任意令牌。
 */

const INDEX = presetIndex as unknown as PresetIndex;

type LoosePart = { type?: string; text?: string };
type LooseMessage = { role?: string; content?: unknown; parts?: LoosePart[] };

/** 从 UI 消息里取最后一条用户文本。结构不认识时返回空串，不猜。 */
export function extractLastUserText(messages: unknown): string {
  if (!Array.isArray(messages)) return "";
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i] as LooseMessage;
    if (!m || m.role !== "user") continue;
    if (Array.isArray(m.parts)) {
      const text = m.parts
        .filter((p) => p && p.type === "text" && typeof p.text === "string")
        .map((p) => p.text as string)
        .join("\n")
        .trim();
      if (text) return text;
    }
    if (typeof m.content === "string" && m.content.trim()) return m.content.trim();
  }
  return "";
}

/** 取候选；返回空数组表示「不注入」——无信号比塞错候选安全。 */
export function buildShortlist(messages: unknown, limit = 3): RankedPreset[] {
  const text = extractLastUserText(messages);
  if (!text || shouldBypassShortlist(text)) return [];
  return rankPresets(text, INDEX, limit);
}

/** 格式化成追加在系统提示后的参考块。 */
export function buildShortlistInstructions(items: RankedPreset[]): string {
  if (!items.length) return "";
  const lines = [
    "## 参考起点（自动检索，不是约束）",
    "",
    "以下自有预设与本条需求最接近，用它们的骨架（色相族、圆角档位、明暗倾向）作为起点，",
    "但必须按用户的品牌描述调整具体颜色；不要照抄它们的色值。",
    "",
    ...items.map((p) => "- " + p.slug + "（" + p.label + "）：" + p.intent),
    "",
    "若用户显式给了颜色或圆角，以用户为准。",
  ];
  return lines.join("\n");
}
