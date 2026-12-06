// better-auth 的错误文案是英文，直接展示给中文用户很突兀。
// 这里按「错误码 → 关键短语 → 兜底」三层匹配，匹配不到的保留原文并打日志，
// 避免把真实原因吞掉。

type AuthErrorLike = {
  code?: string;
  message?: string;
  status?: number;
} | null | undefined;

const RULES: { match: RegExp; zh: string }[] = [
  { match: /invalid (email or password|credentials)|invalid_credentials/i, zh: "邮箱或密码不正确" },
  { match: /user already exists|already registered|user_exists/i, zh: "该邮箱已注册，请直接登录" },
  { match: /password too short|password_too_short/i, zh: "密码太短，至少需要 8 位" },
  { match: /invalid email|email_not_valid|invalid_email/i, zh: "邮箱格式不正确" },
  { match: /email not verified|email_not_verified/i, zh: "邮箱尚未验证" },
  {
    match: /failed to send verification email|send verification email/i,
    zh: "验证邮件发送失败，请联系管理员或稍后重试",
  },
  { match: /invite code|invalid invite|邀请码/i, zh: "邀请码无效或已过期" },
  { match: /too many requests|rate.?limit/i, zh: "操作过于频繁，请稍后再试" },
  { match: /user not found/i, zh: "该邮箱尚未注册，请先创建账号" },
  { match: /missing or null origin|invalid origin/i, zh: "当前访问地址不被允许，请用本站地址访问" },
  { match: /fetch failed|network|timeout|failed to fetch/i, zh: "网络异常，请稍后重试" },
];

const FALLBACK = "操作失败，请稍后重试";

/** 把 better-auth 的错误转成中文提示；匹配不到时返回兜底文案并保留原文到控制台。 */
export function toChineseAuthError(error: AuthErrorLike, fallback = FALLBACK): string {
  if (!error) return fallback;

  const haystack = `${error.code ?? ""} ${error.message ?? ""}`.trim();
  if (!haystack) return fallback;

  for (const rule of RULES) {
    if (rule.match.test(haystack)) return rule.zh;
  }

  if (process.env.NODE_ENV !== "production" && error.message) {
    console.warn("[auth] 未匹配的错误文案：", error.message);
  }
  return fallback;
}

/** 登录弹窗里 catch 到的异常同样走一遍匹配。 */
export function toChineseAuthErrorFromUnknown(error: unknown): string {
  if (error instanceof Error) {
    return toChineseAuthError({ message: error.message });
  }
  return FALLBACK;
}
