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

/**
 * 生产与抽样共用的 brief：候选（可空）+ 硬约束（恒定）。
 *
 * 抽成一个函数是为了不再出现「生产注入 A、脚本注入 B」的偏差——
 * 这一轮的两次纯白背景就是注入点错位造成的。
 */
export function buildGenerationBrief(messages: unknown, limit = 3): string | undefined {
  const items = buildShortlist(messages, limit);
  return [items.length ? buildShortlistInstructions(items) : "", VALUE_CONSTRAINTS].filter(Boolean).join("\n\n");
}

/** 取候选；返回空数组表示「不注入」——无信号比塞错候选安全。 */
export function buildShortlist(messages: unknown, limit = 3): RankedPreset[] {
  const text = extractLastUserText(messages);
  if (!text || shouldBypassShortlist(text)) return [];
  return rankPresets(text, INDEX, limit);
}

/**
 * 内层产值调用的硬约束。
 *
 * 为什么必须在这里再写一遍：外层系统提示（GENERATE_THEME_SYSTEM）**不进入内层调用**——
 * 工具内部那次 streamText/streamObject 只收到 messages 与自己的 system。
 * 在线抽样实测过：不写这段，模型会给出纯白背景（fintech 两次），因为「表面不要纯白」
 * 只存在于它看不到的那份提示里。
 */
export const VALUE_CONSTRAINTS = [
  "## 必须满足的硬约束",
  "",
  "- 亮暗两套都要给全 5 组语义对：background/foreground、card/card-foreground、popover/popover-foreground、primary/primary-foreground、secondary/secondary-foreground",
  "- 表面不要纯黑纯白：light 的 background 用主色相近的极淡染色（例如 #FBF8F3），dark 用极深同族（例如 #171310）",
  "- 正文/卡片/浮层对比度 >= 4.5:1；按钮文字与按钮底 >= 3:1",
  "- 只有一个强调位（primary）；accent 只用于悬停与次级面",
  "- 圆角与字距要明确表态，不要无脑用 0.5rem",
].join("\n");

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
