import { themeValueIssue } from "@/utils/theme-value-guard";

/**
 * 写 CSS 变量。
 *
 * 用 CSSOM 的 setProperty 而不是拼 style 字符串：自定义属性值里若出现 `;`
 * 或 `}`，浏览器会把整条声明判为非法丢弃，不会像字符串拼接那样变成第二条声明。
 * 写之前再过一遍值域校验，历史数据里的注入值连碰都不碰。
 */
export function applyStyleToElement(
  element: HTMLElement,
  key: string,
  value: string
) {
  if (!/^[a-z0-9-]+$/.test(key)) return;
  if (themeValueIssue(key, value) !== null) return;
  element.style.setProperty(`--${key}`, value);
}
