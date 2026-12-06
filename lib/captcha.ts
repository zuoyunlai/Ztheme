/**
 * CAPTCHA 配置：只保护邮箱密码注册，不碰 OAuth。
 *
 * 服务端读 AUTH_CAPTCHA_PROVIDER / AUTH_CAPTCHA_SECRET_KEY；
 * 客户端读 NEXT_PUBLIC_AUTH_CAPTCHA_PROVIDER / NEXT_PUBLIC_AUTH_CAPTCHA_SITE_KEY。
 * 两套都要配：只配服务端不配客户端，注册会因缺 token 被拒；只配客户端不配服务端，
 * 后端不校验（等于没开）。部署文档里写明。
 */
export type CaptchaProvider = "turnstile" | "hcaptcha";

export type CaptchaConfig = {
  provider: CaptchaProvider;
  secretKey: string;
  siteKey?: string;
  expectedAction?: string;
  allowedHostnames?: string[];
};

type Env = Record<string, string | undefined>;

const TURNSTILE_ACTION = "signup";

export function captchaConfigFromEnv(env: Env = process.env): CaptchaConfig | null {
  const raw = env.AUTH_CAPTCHA_PROVIDER?.trim().toLowerCase();
  if (!raw) return null;

  const provider: CaptchaProvider | null =
    raw === "turnstile" || raw === "cloudflare-turnstile"
      ? "turnstile"
      : raw === "hcaptcha" || raw === "h-captcha"
        ? "hcaptcha"
        : null;
  if (!provider) return null;

  const secretKey = env.AUTH_CAPTCHA_SECRET_KEY?.trim();
  if (!secretKey) return null;

  const allowedHostnames = (env.AUTH_CAPTCHA_ALLOWED_HOSTNAMES ?? "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean);

  return {
    provider,
    secretKey,
    siteKey: env.NEXT_PUBLIC_AUTH_CAPTCHA_SITE_KEY?.trim() || undefined,
    ...(provider === "turnstile"
      ? {
          expectedAction: TURNSTILE_ACTION,
          ...(allowedHostnames.length ? { allowedHostnames } : {}),
        }
      : {}),
  };
}

export function isCaptchaConfigured(env: Env = process.env): boolean {
  return captchaConfigFromEnv(env) !== null;
}
