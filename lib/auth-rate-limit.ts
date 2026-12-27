import { createHash } from "node:crypto";

import { jsonError } from "@/lib/error-response";
import { clientIp, rateLimit } from "@/lib/rate-limit";

/**
 * better-auth 认证端点的应用级限流。
 *
 * 为什么需要它：`lib/auth.ts` 在未配置 `TRUSTED_PROXY_CIDRS` 时会设置
 * `advanced.ipAddress.disableIpTracking = true`，以防客户端伪造 X-Real-IP
 * 绕过限流；但当前 better-auth（1.7.x）在 `disableIpTracking` 且取不到 IP 时
 * 会让 `resolveRateLimitConfig` 返回 null，内置限流**整体跳过**（不是退化为
 * 共享桶）。默认部署因此对 sign-in / change-password / reset-password 没有任何
 * 限流。
 *
 * 这里按「请求体里的身份标识（邮箱等）哈希」分桶，不依赖代理头：
 * - 直连部署（TRUSTED_PROXY_HOPS=0）下同样生效，且不会出现全站共享桶互相误伤；
 * - 仅在部署方声明了可信反代、`clientIp()` 能取到可信 IP 时，才额外叠加 IP 维度；
 * - 桶键只含 SHA-256 摘要，不把邮箱/会话明文写进限流存储。
 *
 * 请求体读取的两个要点：
 * 1. 直接读原始请求体（不 clone）：clone 出的分支在超出上限时 `cancel()`
 *    会等待另一分支也被消费，导致请求永久挂起；读完后按原文重建 Request 交给
 *    better-auth，行为等价。
 * 2. 超过上限或无法解析出标识时，不跳过限流：落入按规则共享的 anon 桶
 *    （正常请求都能解析出标识，不会被误伤），超大请求体直接 413 拒绝。
 */

const MAX_BODY_BYTES = 16 * 1024;
const AUTH_BASE_PATH = "/api/auth";

export type AuthIdentifierKind = "email" | "session" | "token";

export type AuthRateLimitRule = {
  id: string;
  matches: (path: string) => boolean;
  limit: number;
  windowSeconds: number;
  identifier: AuthIdentifierKind;
  /** 可信 IP 维度的上限（仅当 clientIp() 非空时生效）。 */
  ipLimit?: number;
};

/** 与 better-auth 内置 special rules 对齐的敏感端点（路径相对 /api/auth）。 */
export const AUTH_RATE_LIMIT_RULES: readonly AuthRateLimitRule[] = [
  {
    id: "sign-in",
    matches: (path) => path.startsWith("/sign-in"),
    limit: 10,
    windowSeconds: 60,
    identifier: "email",
    ipLimit: 30,
  },
  {
    id: "sign-up",
    matches: (path) => path.startsWith("/sign-up"),
    limit: 5,
    windowSeconds: 60,
    identifier: "email",
    ipLimit: 20,
  },
  {
    id: "change-password",
    matches: (path) => path === "/change-password",
    limit: 5,
    windowSeconds: 300,
    identifier: "session",
    ipLimit: 20,
  },
  {
    id: "change-email",
    matches: (path) => path === "/change-email",
    limit: 5,
    windowSeconds: 300,
    identifier: "email",
    ipLimit: 20,
  },
  {
    id: "email-send",
    matches: (path) =>
      path === "/request-password-reset" ||
      path === "/send-verification-email" ||
      path.startsWith("/forget-password") ||
      path.startsWith("/email-otp/"),
    limit: 3,
    windowSeconds: 60,
    identifier: "email",
    ipLimit: 10,
  },
  {
    id: "reset-password",
    matches: (path) => path.startsWith("/reset-password"),
    limit: 5,
    windowSeconds: 60,
    identifier: "token",
    ipLimit: 10,
  },
];

/** 把完整 pathname 映射成相对 /api/auth 的子路径；不属于认证面返回 null。 */
export function authSubPath(pathname: string): string | null {
  const normalized =
    pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  if (normalized === AUTH_BASE_PATH) return "/";
  if (!normalized.startsWith(AUTH_BASE_PATH + "/")) return null;
  return normalized.slice(AUTH_BASE_PATH.length);
}

export function resolveAuthRateLimitRule(
  pathname: string
): { rule: AuthRateLimitRule; path: string } | null {
  const path = authSubPath(pathname);
  if (!path) return null;
  const rule = AUTH_RATE_LIMIT_RULES.find((candidate) => candidate.matches(path));
  return rule ? { rule, path } : null;
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

type BodyRead = { kind: "ok"; text: string } | { kind: "too_large" };

/**
 * 读取原始请求体（不 clone），按字节上限截断。
 * 超限时对原始流调用 cancel 是安全的（没有 tee 分支）。
 */
async function readRequestBody(request: Request): Promise<BodyRead> {
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return { kind: "too_large" };
  }
  if (!request.body) return { kind: "ok", text: "" };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => {});
        return { kind: "too_large" };
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // 流已关闭时 releaseLock 可能抛错，忽略
    }
  }

  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { kind: "ok", text: new TextDecoder().decode(bytes) };
}

/** 按已读出的原文重建请求，交给 better-auth handler（保留方法、URL、Cookie 等头）。 */
function rebuildRequest(request: Request, bodyText: string): Request {
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  headers.delete("transfer-encoding");
  return new Request(request.url, {
    method: request.method,
    headers,
    body: bodyText,
  });
}

/** 解析请求体字段：支持 JSON 与 application/x-www-form-urlencoded。 */
function parseBodyFields(
  text: string,
  contentType: string | null
): Record<string, unknown> | null {
  if (!text) return null;

  const parseForm = (): Record<string, unknown> | null => {
    const params = new URLSearchParams(text);
    const out: Record<string, unknown> = {};
    let count = 0;
    params.forEach((value, key) => {
      out[key] = value;
      count += 1;
    });
    return count > 0 ? out : null;
  };

  if ((contentType ?? "").toLowerCase().includes("application/x-www-form-urlencoded")) {
    return parseForm();
  }

  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return parseForm();
  }
}

function stringField(body: Record<string, unknown> | null, keys: readonly string[]): string | null {
  if (!body) return null;
  for (const key of keys) {
    const value = body[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function cookieDigest(request: Request): string | null {
  const cookie = request.headers.get("cookie");
  if (!cookie) return null;
  return "session:" + digest("cookie:" + cookie);
}

/**
 * 解析分桶标识。拿不到时回落到 "anon"：除 /sign-in/social（请求体里本来
 * 就没有标识）外，anon 仍会进入按规则共享的桶，避免超大/异常请求体绕过限流。
 */
export function resolveAuthIdentifier(
  kind: AuthIdentifierKind,
  request: Request,
  body: Record<string, unknown> | null
): string {
  if (kind === "email") {
    const email = stringField(body, ["email", "newEmail", "phoneNumber", "username"]);
    if (email) return "email:" + digest(email.toLowerCase());
    return cookieDigest(request) ?? "anon";
  }

  if (kind === "token") {
    const token = stringField(body, ["token"]);
    if (token) return "token:" + digest(token);
    return cookieDigest(request) ?? "anon";
  }

  return cookieDigest(request) ?? "anon";
}

function rateLimitedResponse(reset: number): Response {
  const response = jsonError("RATE_LIMITED", "尝试过于频繁，请稍后再试", undefined, 429);
  response.headers.set("Retry-After", String(Math.max(1, Math.ceil((reset - Date.now()) / 1000))));
  return response;
}

export type AuthRateLimitResult = {
  /** 命中限流或请求体超限时返回的响应；放行时为 null。 */
  response: Response | null;
  /** 放行时交给 better-auth handler 的请求（可能已按读出的请求体重建）。 */
  request: Request;
};

/**
 * 在交给 better-auth handler 之前执行限流；命中返回 429/413，放行返回重建后的请求。
 *
 * 只拦 POST（所有敏感写端点都是 POST）。不传 failClosed：KV 故障时 rateLimit
 * 会退化为进程内固定窗口，避免 KV 一挂所有人登录都 503。
 */
export async function enforceAuthRateLimit(request: Request): Promise<AuthRateLimitResult> {
  if (request.method !== "POST") return { response: null, request };

  let pathname: string;
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    return { response: null, request };
  }

  const resolved = resolveAuthRateLimitRule(pathname);
  if (!resolved) return { response: null, request };

  const { rule, path } = resolved;

  let body: Record<string, unknown> | null = null;
  let forwardRequest = request;
  let tooLarge = false;

  if (rule.identifier !== "session") {
    const read = await readRequestBody(request);
    if (read.kind === "too_large") {
      tooLarge = true;
    } else {
      body = parseBodyFields(read.text, request.headers.get("content-type"));
      forwardRequest = rebuildRequest(request, read.text);
    }
  }

  const identifier = resolveAuthIdentifier(rule.identifier, request, body);
  const checks: { key: string; limit: number }[] = [];

  // /sign-in/social 请求体里本来就没有邮箱等标识，不建共享桶，避免误伤所有
  // 第三方登录；其余规则在标识缺失（超大/异常请求体）时仍进按规则共享的 anon 桶。
  const isSocialSignIn = path === "/sign-in/social" || path.startsWith("/sign-in/social/");
  if (identifier !== "anon" || !isSocialSignIn) {
    checks.push({ key: `auth:${rule.id}:${identifier}`, limit: rule.limit });
  }

  const ip = clientIp(request.headers);
  if (ip && rule.ipLimit) {
    checks.push({ key: `auth:${rule.id}:ip:${ip}`, limit: rule.ipLimit });
  }

  for (const check of checks) {
    const result = await rateLimit(check.key, {
      limit: check.limit,
      windowSeconds: rule.windowSeconds,
    });
    if (!result.success) return { response: rateLimitedResponse(result.reset), request };
  }

  if (tooLarge) {
    return {
      response: jsonError("VALIDATION_ERROR", "请求体过大", undefined, 413),
      request,
    };
  }

  return { response: null, request: forwardRequest };
}
