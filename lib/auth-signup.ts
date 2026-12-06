/**
 * 邮箱密码注册策略。
 *
 * 背景：免费 AI 额度按账号发，邮箱密码注册不验证时，一次性邮箱可以
 * 无限刷额度、发布垃圾主题。生产要求邮件服务是硬前提；没有邮件服务时
 * 直接关闭注册（已有密码账号仍可登录），而不是静默放行。
 */
import { isEmailConfigured } from "./email";

export type PasswordSignupEnv = {
  nodeEnv?: string;
  allowPasswordSignup?: string;
  requireEmailVerification?: string;
  emailConfigured: boolean;
};

export type PasswordSignupPolicy = {
  /** 是否允许创建新的邮箱密码账号 */
  enabled: boolean;
  /** 是否要求邮箱验证后才能建立会话 */
  requireEmailVerification: boolean;
};

export function passwordSignupPolicy(env: PasswordSignupEnv): PasswordSignupPolicy {
  const production = env.nodeEnv === "production";

  if (!production) {
    return {
      enabled: true,
      // 开发期默认免验证；显式要求时仍需邮件服务，否则注册会失败并提示。
      requireEmailVerification:
        env.requireEmailVerification === "1" && env.emailConfigured,
    };
  }

  // 生产：必须显式开启，且必须配置邮件 webhook；否则注册关闭。
  const enabled = env.allowPasswordSignup === "1" && env.emailConfigured;
  return { enabled, requireEmailVerification: enabled };
}

/** 从当前环境读取策略；auth 与布局层共用，避免两处各读一套 env。 */
export function getPasswordSignupPolicy(): PasswordSignupPolicy {
  return passwordSignupPolicy({
    nodeEnv: process.env.NODE_ENV,
    allowPasswordSignup: process.env.AUTH_ALLOW_PASSWORD_SIGNUP,
    requireEmailVerification: process.env.AUTH_REQUIRE_EMAIL_VERIFICATION,
    emailConfigured: isEmailConfigured(),
  });
}
