import * as culori from "culori";

/**
 * 校验并归一用户手输的颜色。
 *
 * 之前的行为是「输入什么就存什么」（debounce 后直接 onChange），于是 `112233`、
 * `zzz` 这类非法值会静默进 store，再被当成 CSS 变量写进 `:root` —— 浏览器直接忽略，
 * 表现为「改了颜色但预览没反应」，排查成本全在用户那边。
 *
 * 这里只放行 culori 能解析的 CSS 颜色（hex / rgb() / hsl() / oklch() / 命名色）。
 * 注意：占位符里写的 "tailwind" 令牌**本仓并没有解析器**（无 tailwind 色板映射），
 * 传 `blue-500` 这种只会产出非法 CSS，所以一并拒掉，占位符也改成实话。
 */
export function normalizeColorInput(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  // 裸 hex（112233）在 CSS 里非法，但人人都这么输；补个 # 比让人重打一遍更合理
  if (/^([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)) {
    return "#" + value;
  }
  try {
    const parsed = culori.parse(value);
    if (!parsed) return null;
  } catch {
    return null;
  }
  return value;
}
