import assert from "node:assert/strict";
import test from "node:test";

import { captchaConfigFromEnv, isCaptchaConfigured } from "../lib/captcha";

test("未配置 provider 或 secret 时关闭 CAPTCHA", () => {
  assert.equal(captchaConfigFromEnv({}), null);
  assert.equal(captchaConfigFromEnv({ AUTH_CAPTCHA_PROVIDER: "turnstile" }), null);
  assert.equal(
    captchaConfigFromEnv({ AUTH_CAPTCHA_PROVIDER: "unknown", AUTH_CAPTCHA_SECRET_KEY: "s" }),
    null
  );
  assert.equal(isCaptchaConfigured({}), false);
});

test("Turnstile 配置：带 action 与 allowed hostnames", () => {
  const config = captchaConfigFromEnv({
    AUTH_CAPTCHA_PROVIDER: "turnstile",
    AUTH_CAPTCHA_SECRET_KEY: "secret",
    NEXT_PUBLIC_AUTH_CAPTCHA_SITE_KEY: "site-key",
    AUTH_CAPTCHA_ALLOWED_HOSTNAMES: "ztheme.example.com, www.ztheme.example.com",
  });
  assert.deepEqual(config, {
    provider: "turnstile",
    secretKey: "secret",
    siteKey: "site-key",
    expectedAction: "signup",
    allowedHostnames: ["ztheme.example.com", "www.ztheme.example.com"],
  });
  assert.equal(isCaptchaConfigured({ AUTH_CAPTCHA_PROVIDER: "turnstile", AUTH_CAPTCHA_SECRET_KEY: "s" }), true);
});

test("hCaptcha 配置：不改写 action/hostnames", () => {
  const config = captchaConfigFromEnv({
    AUTH_CAPTCHA_PROVIDER: "hcaptcha",
    AUTH_CAPTCHA_SECRET_KEY: "hsecret",
    NEXT_PUBLIC_AUTH_CAPTCHA_SITE_KEY: "hsite",
    AUTH_CAPTCHA_ALLOWED_HOSTNAMES: "ztheme.example.com",
  });
  assert.deepEqual(config, {
    provider: "hcaptcha",
    secretKey: "hsecret",
    siteKey: "hsite",
  });
});
