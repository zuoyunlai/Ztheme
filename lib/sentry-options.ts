/**
 * Sentry 11 的 `dataCollection` 隐私口径。
 *
 * v11 移除了 `sendDefaultPii`，且默认改为「尽量多收」：用户身份、Cookie、
 * 请求/响应体、AI 输入输出、数据库查询数据都会上报。本站的请求会带上
 * 登录 Cookie 与 AI 提示词，因此这里显式还原 v10 `sendDefaultPii: false`
 * 行为：不收集用户身份、Cookie、请求体与 AI 输入输出，只保留错误定位所需
 * 的堆栈与脱敏后的请求头/URL 参数。
 */
export const SENTRY_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpBodies: [],
  genAI: { inputs: false, outputs: false },
  databaseQueryData: false,
  httpHeaders: {
    request: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
    response: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
  },
  urlQueryParams: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
};
