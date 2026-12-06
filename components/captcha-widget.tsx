"use client";

import { useEffect, useRef } from "react";

type TurnstileApi = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
      action?: string;
    }
  ) => string;
};

type HCaptchaApi = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
    }
  ) => string;
};

const PROVIDER = process.env.NEXT_PUBLIC_AUTH_CAPTCHA_PROVIDER?.trim().toLowerCase();
const SITE_KEY = process.env.NEXT_PUBLIC_AUTH_CAPTCHA_SITE_KEY?.trim();

const SCRIPT: Record<string, { id: string; src: string }> = {
  turnstile: {
    id: "ztheme-turnstile",
    src: "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit",
  },
  hcaptcha: {
    id: "ztheme-hcaptcha",
    src: "https://js.hcaptcha.com/1/api.js?render=explicit",
  },
};

/**
 * 注册 CAPTCHA widget。未配置时什么都不渲染，也不加载第三方脚本。
 * token 通过 x-captcha-response 头交给 better-auth 的 captcha 插件。
 */
export function CaptchaWidget({ onToken }: { onToken: (token: string | null) => void }) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!PROVIDER || !SITE_KEY || !SCRIPT[PROVIDER]) return;

    const render = () => {
      const element = container.current;
      if (!element) return;
      const globalWindow = window as unknown as {
        turnstile?: TurnstileApi;
        hcaptcha?: HCaptchaApi;
      };
      const api = PROVIDER === "turnstile" ? globalWindow.turnstile : globalWindow.hcaptcha;
      if (!api) return;

      api.render(element, {
        sitekey: SITE_KEY,
        callback: (token) => onToken(token),
        "expired-callback": () => onToken(null),
        "error-callback": () => onToken(null),
        ...(PROVIDER === "turnstile" ? { action: "signup" } : {}),
      });
    };

    const config = SCRIPT[PROVIDER];
    if (document.getElementById(config.id)) {
      render();
      return;
    }

    const script = document.createElement("script");
    script.id = config.id;
    script.src = config.src;
    script.async = true;
    script.defer = true;
    script.onload = render;
    document.head.appendChild(script);
  }, [onToken]);

  if (!PROVIDER || !SITE_KEY || !SCRIPT[PROVIDER]) return null;
  return <div ref={container} className="flex justify-center" />;
}
