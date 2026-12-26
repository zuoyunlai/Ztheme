/**
 * 令牌分类：颜色 vs 非颜色。
 *
 * 多品牌（styles.brands）只管颜色——字体、字距、圆角、边框粗细、间距、阴影属于排版体系，
 * 全项目共用一套，所以这些键永远写在默认集里，不进品牌。
 *
 * 放在零依赖 .mjs 里：TS 模块与纯 node 门禁脚本（check-presets / check-aesthetics）
 * 共用同一份判定，新增非颜色令牌只改这里。
 */
export const NON_COLOR_TOKEN = /(radius|border-width|font-|tracking|spacing|letter-|shadow|leading)/i;

/** @param {string} key */
export function isColorToken(key) {
  return !NON_COLOR_TOKEN.test(key);
}
