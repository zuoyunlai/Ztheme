/**
 * 令牌分类：颜色 vs 非颜色。
 *
 * 多品牌（styles.brands）只管颜色——字体、字距、圆角、间距、阴影属于排版体系，
 * 全项目共用一套，所以这些键永远写在默认集里，不进品牌。
 */
const NON_COLOR_TOKEN = /(radius|font-|tracking|spacing|letter-|shadow|leading)/i;

export function isColorToken(key: string): boolean {
  return !NON_COLOR_TOKEN.test(key);
}
