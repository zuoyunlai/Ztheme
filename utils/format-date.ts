// 日期/数字本地化工具。
//
// 为什么要有这个文件：此前日期格式化在 8 处各写一遍，其中 5 处硬编码 "en-US"
// （中文界面显示 "Jun 12, 2025"），3 处传 [] 依赖浏览器默认 locale（服务端渲染与
// 客户端可能不一致，是 hydration mismatch 的经典成因）。统一走 zh-CN。

type DateInput = string | number | Date;

const DEFAULT_LOCALE = "zh-CN";

function toDate(value: DateInput): Date {
  return value instanceof Date ? value : new Date(value);
}

/** 通用日期格式化，默认「2025年6月12日」式。 */
export function formatDate(
  value: DateInput,
  options: Intl.DateTimeFormatOptions = { year: "numeric", month: "long", day: "numeric" },
  locale: string = DEFAULT_LOCALE
): string {
  return new Intl.DateTimeFormat(locale, options).format(toDate(value));
}

/** 短日期，用于列表/图表轴：「6月12日」。 */
export function formatShortDate(value: DateInput): string {
  return formatDate(value, { month: "short", day: "numeric" });
}

/** 时间，用于当天视图：「14:05」。 */
export function formatTime(value: DateInput): string {
  return formatDate(value, { hour: "2-digit", minute: "2-digit" });
}

/** 日期 + 时间，用于版本历史/登录设备等列表；默认 24 小时制。 */
export function formatDateTime(
  value: DateInput,
  options: { locale?: string; hour12?: boolean } = {}
): string {
  const { locale = DEFAULT_LOCALE, hour12 = false } = options;
  return formatDate(
    value,
    {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12,
    },
    locale
  );
}

/** 数字千分位，跟随中文分组习惯。 */
export function formatNumber(value: number, locale: string = DEFAULT_LOCALE): string {
  return new Intl.NumberFormat(locale).format(value);
}
