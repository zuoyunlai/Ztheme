import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { LookupAddress } from "node:dns";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import type { IncomingMessage } from "node:http";

/**
 * 抓取用户提供的 URL 前的 SSRF 防护。
 *
 * 拦截：非 http(s)、带账号密码、非 80/443 端口、localhost/内网域名、
 * DNS 解析到私网/回环/链路本地地址、跨域重定向到私网。
 *
 * R-07：**消除 DNS rebinding 窗口**。
 * 改动前这里先 lookup 校验一次、随后交给 fetch 由运行时**再解析一次**，
 * 两次之间把 DNS 改成 127.0.0.1 就能打穿（TOCTOU）。
 * 现在把校验通过的 IP **钉进连接**（自定义 lookup），
 * 实际建立连接的那个 IP 就是刚校验过的那个，中间没有第二次解析。
 */

/** IPv4 私网/保留网段。 */
const PRIVATE_V4 = [
  /^0\./, // 0.0.0.0/8「本网络」
  /^10\./, // 10.0.0.0/8
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, // 100.64.0.0/10 CGNAT（含 100.100.100.200 元数据）
  /^127\./, // 127.0.0.0/8 回环
  /^169\.254\./, // 169.254.0.0/16 链路本地（含 169.254.169.254 云元数据）
  /^172\.(1[6-9]|2\d|3[01])\./, // 172.16.0.0/12
  /^192\.0\.0\./, // 192.0.0.0/24 IETF 协议保留
  /^192\.0\.2\./, // 192.0.2.0/24 文档用
  /^192\.88\.99\./, // 192.88.99.0/24 6to4 中继
  /^192\.168\./, // 192.168.0.0/16
  /^198\.(1[89]|2[01])\./, // 198.18.0.0/15 基准测试
  /^198\.51\.100\./, // 198.51.100.0/24 文档用
  /^203\.0\.113\./, // 203.0.113.0/24 文档用
  /^224\./, // 224.0.0.0/4 组播
  /^240\./, // 240.0.0.0/4 保留
];

/**
 * IPv6 私网/特殊地址前缀。
 *
 * 用字符串前缀判断（IPv6 的十六进制表示不补零，直接前缀匹配即可）。
 */
const PRIVATE_V6_PREFIXES = [
  "::", // ::/128 未指定、::1 回环
  "fe8", // fe80::/10 链路本地
  "fe9",
  "fea",
  "feb",
  "fc", // fc00::/7 唯一本地地址
  "fd",
  "2002:", // 2002::/16 6to4
  "2001:0:", // 2001:0000::/32 Teredo
  "64:ff9b:", // 64:ff9b::/96 NAT64
];

/** 展开 IPv6（支持 `::` 压缩与末尾内嵌点分 IPv4）；无法解析返回 null。 */
function expandIpv6(value: string): number[] | null {
  const [head, tail, extra] = value.split("::");
  if (extra !== undefined) return null;

  const parse = (part: string): number[] | null => {
    if (part === "") return [];
    const groups: number[] = [];
    for (const group of part.split(":")) {
      if (group.includes(".")) {
        const octets = group.split(".").map(Number);
        if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
          return null;
        }
        groups.push((octets[0]! << 8) | octets[1]!, (octets[2]! << 8) | octets[3]!);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
        groups.push(parseInt(group, 16));
      }
    }
    return groups;
  };

  const left = parse(head ?? "");
  const right = tail === undefined ? [] : parse(tail);
  if (!left || !right) return null;
  if (tail === undefined) return left.length === 8 ? left : null;

  const zeros = 8 - left.length - right.length;
  if (zeros < 1) return null;
  return [...left, ...Array.from({ length: zeros }, () => 0), ...right];
}

/** IPv4-mapped / IPv4-compatible 地址里内嵌的点分 IPv4；不是这类地址返回 null。 */
function embeddedIpv4(groups: number[]): string | null {
  const mapped = groups.slice(0, 5).every((n) => n === 0) && groups[5] === 0xffff;
  const compatible = groups.slice(0, 6).every((n) => n === 0);
  if (!mapped && !compatible) return null;
  const high = groups[6]!;
  const low = groups[7]!;
  return [high >> 8, high & 0xff, low >> 8, low & 0xff].join(".");
}

export function isPrivateIp(ip: string): boolean {
  if (ip.includes(":")) {
    const value = ip.toLowerCase();
    // 先展开再判断：`::ffff:7f00:1` 这种十六进制写法的 IPv4-mapped
    // 地址与 `::ffff:127.0.0.1` 等价，只看字符串前缀会把它当成公网。
    const groups = expandIpv6(value);
    if (!groups) return true; // 无法解析的 IPv6 一律不放行（fail closed）
    const v4 = embeddedIpv4(groups);
    if (v4) return PRIVATE_V4.some((pattern) => pattern.test(v4));
    return PRIVATE_V6_PREFIXES.some((prefix) => value.startsWith(prefix));
  }
  return PRIVATE_V4.some((pattern) => pattern.test(ip));
}

export function isBlockedHostname(hostname: string): boolean {
  // WHATWG URL 会把 IPv6 字面量带方括号交给 hostname（如 `[::1]`），
  // 不去掉的话 net.isIP 判定为 0，等于跳过私网检查。
  const host = hostname
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^\[|\]$/g, "");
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

/** 校验并返回该域名当前可用的公网 IP。 */
async function resolvePublicIp(hostname: string): Promise<{ address: string; family: number }> {
  const records = await lookup(hostname, { all: true, verbatim: true });
  if (records.length === 0) throw new Error("无法解析域名");
  const publicRecord = records.find((record) => !isPrivateIp(record.address));
  if (!publicRecord) {
    throw new Error("不允许访问内网或本机地址");
  }
  return { address: publicRecord.address, family: publicRecord.family };
}

/**
 * 带 IP 钉定的请求。
 *
 * 用 node:http / node:https 而不是 fetch，原因只有一个：**能控制 DNS 解析**。
 * 自定义 lookup 把解析结果固定成刚校验过的那个 IP，实际连接不再重新解析，
 * DNS rebinding 的 TOCTOU 窗口因此消失。
 *
 * TLS 仍按原域名校验（SNI + 证书校验都走 hostname），只是把「连哪个 IP」
 * 换成了已校验的那个。
 */
function requestPinned(
  url: URL,
  pinned: { address: string; family: number },
  options: { timeoutMs: number; userAgent: string; accept: string; maxBytes: number }
): Promise<{ status: number; headers: IncomingMessage["headers"]; body: () => Promise<string> }> {
  const isHttps = url.protocol === "https:";
  const doRequest = isHttps ? httpsRequest : httpRequest;

  return new Promise((resolve, reject) => {
    const req = doRequest(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: "GET",
        headers: {
          host: url.host,
          "user-agent": options.userAgent,
          accept: options.accept,
          connection: "close",
        },
        // 关键：解析固定到已校验的公网 IP，运行时不再做第二次解析
        lookup: (
          _hostname: string,
          _lookupOptions: unknown,
          callback: (
            err: NodeJS.ErrnoException | null,
            address: string | LookupAddress[],
            family: number
          ) => void
        ) => {
          callback(null, pinned.address, pinned.family);
        },
        agent: false,
      },
      (res) => {
        resolve({
          status: res.statusCode ?? 0,
          headers: res.headers,
          body: () => readCappedText(res, options.maxBytes),
        });
      }
    );

    req.setTimeout(options.timeoutMs, () => {
      req.destroy(new Error("请求超时"));
    });
    req.on("error", reject);
    req.end();
  });
}

async function readCappedText(response: IncomingMessage, maxBytes: number): Promise<string> {
  const chunks: Buffer[] = [];
  let received = 0;

  for await (const chunk of response) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    received += buf.byteLength;
    if (received > maxBytes) {
      response.destroy();
      throw new Error("页面超过大小上限");
    }
    chunks.push(buf);
  }

  return Buffer.concat(chunks).toString("utf8");
}

export async function safeFetchText(
  input: string,
  options: { maxBytes?: number; maxRedirects?: number; timeoutMs?: number } = {}
): Promise<{ url: string; text: string; contentType: string }> {
  const maxBytes = options.maxBytes ?? 512 * 1024;
  const maxRedirects = options.maxRedirects ?? 3;
  const timeoutMs = options.timeoutMs ?? 8000;
  const userAgent = "ZthemeThemeExtractor/1.0 (+https://github.com/zuoyunlai/Ztheme)";
  const accept = "text/html, text/css;q=0.9, */*;q=0.1";

  let current = new URL(input);

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    // 先做协议/端口/主机名检查，再解析出**要钉住的那个 IP**
    if (current.protocol !== "http:" && current.protocol !== "https:") {
      throw new Error("只支持 http/https 地址");
    }
    if (current.username || current.password) {
      throw new Error("地址不能包含账号密码");
    }
    if (current.port && current.port !== "80" && current.port !== "443") {
      throw new Error("只支持 80/443 端口");
    }
    if (isBlockedHostname(current.hostname)) {
      throw new Error("不允许访问内网或本机地址");
    }

    const pinned = await resolvePublicIp(current.hostname);

    const response = await requestPinned(current, pinned, {
      timeoutMs,
      userAgent,
      accept,
      maxBytes,
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.location;
      if (!location) throw new Error("重定向缺少目标地址");
      current = new URL(location, current);
      continue;
    }

    if (response.status < 200 || response.status >= 300) {
      throw new Error(`目标页面返回 ${response.status}`);
    }

    const contentType = String(response.headers["content-type"] ?? "");
    if (!/text\/html|text\/css|application\/xhtml/i.test(contentType)) {
      throw new Error("目标不是 HTML / CSS 页面");
    }

    const text = await response.body();
    return { url: current.toString(), text, contentType };
  }

  throw new Error("重定向次数过多");
}
