import type { ThemeStyles } from "@/types/theme";
import { brandSelectors, safeBrandEntries } from "@/utils/brand-css";
import { themeValueIssue } from "@/utils/theme-value-guard";
import { isColorToken } from "@/utils/token-kinds";

/**
 * 把多品牌 token 集转成 shadcn registry 能吃的 css 对象。
 *
 * registry item 的 `css` 支持选择器嵌套，所以品牌就落成
 * `[data-brand="x"]`（浅色）与 `[data-brand="x"].dark`（深色）两段。
 * 不这么做的话，`npx shadcn add` 装下来的主题**只带默认配色**——用户在编辑器里
 * 配好的多品牌会静默消失，而这正是「用 registry 分发」最该保住的东西。
 */
export function brandRegistryCss(
  brands: ThemeStyles["brands"],
  convertColor: (value: string) => string
): Record<string, Record<string, string>> {
  if (!brands) return {};

  const out: Record<string, Record<string, string>> = {};
  for (const [id, set] of safeBrandEntries(brands)) {
    const toVars = (source: Record<string, unknown>) => {
      const vars: Record<string, string> = {};
      for (const [key, value] of Object.entries(source)) {
        if (typeof value !== "string") continue;
        if (!isColorToken(key)) continue;
        if (themeValueIssue(key, value)) continue;
        vars["--" + key] = convertColor(value);
      }
      return vars;
    };

    const selectors = brandSelectors(id);
    out[selectors.light] = toVars(set.light as Record<string, unknown>);
    const darkVars = toVars(set.dark as Record<string, unknown>);
    if (Object.keys(darkVars).length > 0) out[selectors.dark] = darkVars;
  }
  return out;
}
