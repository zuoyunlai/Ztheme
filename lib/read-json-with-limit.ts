import { ValidationError } from "@/types/errors";

export class RequestBodyTooLargeError extends Error {
  constructor(maxBytes: number) {
    super(`请求体超过 ${maxBytes} 字节上限`);
    this.name = "RequestBodyTooLargeError";
  }
}

export class RequestBodyInvalidJsonError extends Error {
  constructor() {
    super("请求体不是合法 JSON");
    this.name = "RequestBodyInvalidJsonError";
  }
}

type BodyRequest = Pick<Request, "headers" | "body">;

/**
 * 带字节上限的文本读取。
 *
 * `req.text()` 会先把整个请求体读完再交给我们，事后再查大小已经没有意义：
 * chunked 请求没有 content-length，几十 MB 的负载在检查前就已经进内存。
 * 这里按块读取，越过上限立即取消流。
 */
export async function readTextWithLimit(req: BodyRequest, maxBytes: number): Promise<string> {
  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > maxBytes) {
    throw new RequestBodyTooLargeError(maxBytes);
  }

  if (!req.body) return "";

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new RequestBodyTooLargeError(maxBytes);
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

/** 带字节上限的 JSON 读取。 */
export async function readJsonWithLimit(req: BodyRequest, maxBytes: number): Promise<unknown> {
  const text = await readTextWithLimit(req, maxBytes);
  try {
    return JSON.parse(text);
  } catch {
    throw new RequestBodyInvalidJsonError();
  }
}

/**
 * 读取 JSON 请求体，并把解析错误统一映射成 ValidationError。
 *
 * 路由只需要处理业务校验，不用每个都抄一遍「超限 / 非法 JSON」的 try/catch。
 */
export async function readJsonBody(
  req: BodyRequest,
  maxBytes: number,
  options: { tooLargeMessage?: string; invalidJsonMessage?: string } = {}
): Promise<unknown> {
  try {
    return await readJsonWithLimit(req, maxBytes);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      throw new ValidationError(options.tooLargeMessage ?? "请求体过大");
    }
    if (error instanceof RequestBodyInvalidJsonError) {
      throw new ValidationError(options.invalidJsonMessage ?? "请求体不是合法 JSON");
    }
    throw error;
  }
}
