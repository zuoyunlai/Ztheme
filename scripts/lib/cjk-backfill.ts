import { stackCjkOk } from "@/utils/cjk-check";
import { withCjkStack } from "@/utils/preset-fonts";

/**
 * 旧主题字体栈回填的纯函数部分。
 *
 * 背景：2026-11-28 之前保存的主题，字体栈是 `Inter, ui-sans-serif, sans-serif`
 * 这种纯拉丁栈，CJK 判定永远不过。这里只做一件事：给「确实缺少中文回退」的
 * 栈追加回退链，其他令牌一律不动。
 *
 * 刻意不自动化的情况：
 * - 栈里已经有日文/韩文字体（Hiragino、Yu Gothic、Noto * JP…）：它们覆盖汉字码位，
 *   后面再追加中文族根本轮不到，改了只会得到「通过但字形仍是日文」的假绿。
 * - 缺字体令牌：补什么字体是设计决定，交给人。
 */

type Mode = Record<string, unknown>;
type Styles = { light?: Mode; dark?: Mode; [key: string]: unknown };

// Hiragino Sans GB 是中文回退（简体），不是日文字体——不能因为栈里有它就把整套主题
// 判成「日文/韩文」跳过。我们自己补的回退链里就带这一项，误判会让回填对
// 「深色模式已带中文链、浅色仍是纯拉丁栈」的主题一声不响地跳过。
const JP_KR =
  /(hiragino(?!\s+sans\s+gb)|yu gothic|yu mincho|meiryo|ms gothic|ms mincho|noto (sans|serif) jp|source han (sans|serif) jp|zen kaku|shippori|biz udp|osaka|takao|nanum|malgun|apple sd gothic)/i;

const TOKENS = [
  ["font-sans", "sans"],
  ["font-serif", "serif"],
] as const;

const hasJpFamily = (stack: string) => JP_KR.test(stack.replace(/['"]/g, ""));

export type BackfillPlan<T extends Styles = Styles> = {
  changed: boolean;
  styles: T;
  /** 需要人工处理的原因；空数组表示要么全改好了、要么本来就合格 */
  skipped: string[];
};

export function planCjkBackfill<T extends Styles>(input: T): BackfillPlan<T> {
  const next = { ...input } as Styles;
  const reasons = new Set<string>();

  // 先整体扫一遍日韩字体：命中就整套跳过，不做「半自动」。
  for (const mode of ["light", "dark"] as const) {
    const block = input?.[mode] as Mode | undefined;
    if (!block) continue;
    for (const [token] of TOKENS) {
      const stack = block[token];
      if (typeof stack === "string" && hasJpFamily(stack)) {
        reasons.add("含日文/韩文字体（需人工选中文家族）");
      }
    }
  }
  if (reasons.size > 0) {
    return { changed: false, styles: input, skipped: [...reasons] };
  }

  let changed = false;
  for (const mode of ["light", "dark"] as const) {
    const block = input?.[mode] as Mode | undefined;
    if (!block) continue;
    let updated: Mode | null = null;
    for (const [token, kind] of TOKENS) {
      const stack = block[token];
      if (typeof stack !== "string" || !stack.trim()) {
        reasons.add("缺 " + token + "（需人工补）");
        continue;
      }
      if (stackCjkOk(stack)) continue;
      updated = updated ?? { ...block };
      updated[token] = withCjkStack(stack, kind);
      changed = true;
    }
    if (updated) next[mode] = updated;
  }

  return { changed, styles: next as T, skipped: [...reasons] };
}
