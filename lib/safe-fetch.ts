import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * 抓取用户提供的 URL 前的 SSRF 防护。
 *
 * 拦截：非 http(s)、带账号密码、非 80/443 端口、localhost/内网域名、
 * DNS 解析到私网/回环/链路本地地址、跨域重定向到私网。
 * 残余风险：DNS rebinding（解析后到实际连接之间 IP 可能变化），
 * 因此只用于公开页面抓取，且抓取结果不落库。
 */

const PRIVATE_V4 = [
  /^0\./,
  /^10\./,
  /^127\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
];

export function isPrivateIp(ip: string): boolean {
  if (ip.includes(":")) {
    const value = ip.toLowerCase();
    if (value === "::" || value === "::1") return true;
    if (value.startsWith("fe80:") || value.startsWith("fc") || value.startsWith("fd")) return true;
    if (value.startsWith("::ffff:")) return isPrivateIp(value.slice("::ffff:".length));
    return false;
  }
  return PRIVATE_V4.some((pattern) => pattern.test(ip));
}

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (host.endsWith(".local") || host.endsWith(".internal")) return true;
  if (host === "metadata.google.internal" || host === "metadata") return true;
  if (isIP(host)) return isPrivateIp(host);
  return false;
}

export async function assertPublicUrl(url: URL): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("只支持 http/https 地址");
  }
  if (url.username || url.password) {
    throw new Error("地址不能包含账号密码");
  }
  if (url.port && url.port !== "80" && url.port !== "443") {
    throw new Error("只支持 80/443 端口");
  }
  if (isBlockedHostname(url.hostname)) {
    throw new Error("不允许访问内网或本机地址");
  }

  const records = await lookup(url.hostname, { all: true, verbatim: true });
  if (records.length === 0) throw new Error("无法解析域名");
  if (records.some((record) => isPrivateIp(record.address))) {
    throw new Error("不允许访问内网或本机地址");
  }
}

async function readCappedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return "";

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error("页面超过大小上限");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export async function safeFetchText(
  input: string,
  options: { maxBytes?: number; maxRedirects?: number; timeoutMs?: number } = {}
): Promise<{ url: string; text: string; contentType: string }> {
  const maxBytes = options.maxBytes ?? 512 * 1024;
  const maxRedirects = options.maxRedirects ?? 3;
  const timeoutMs = options.timeoutMs ?? 8000;

  let current = new URL(input);

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    await assertPublicUrl(current);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetch(current, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": "ZthemeThemeExtractor/1.0 (+https://github.com/zuoyunlai/Ztheme)",
          accept: "text/html, text/css;q=0.9, */*;q=0.1",
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new Error("重定向缺少目标地址");
      current = new URL(location, current);
      continue;
    }

    if (!response.ok) {
      throw new Error(`目标页面返回 ${response.status}`);
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!/text\/html|text\/css|application\/xhtml/i.test(contentType)) {
      throw new Error("目标不是 HTML / CSS 页面");
    }

    const text = await readCappedText(response, maxBytes);
    return { url: current.toString(), text, contentType };
  }

  throw new Error("重定向次数过多");
}
