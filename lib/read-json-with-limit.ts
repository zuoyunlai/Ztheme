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

/**
 * 带字节上限的 JSON 读取。
 *
 * `req.json()` 会先把整个请求体读完再交给我们，事后再查大小已经没有意义：
 * chunked 请求没有 content-length，几十 MB 的负载在检查前就已经进内存。
 * 这里按块读取，越过上限立即取消流。
 */
export async function readJsonWithLimit(
  req: Pick<Request, "headers" | "body">,
  maxBytes: number
): Promise<unknown> {
  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > maxBytes) {
    throw new RequestBodyTooLargeError(maxBytes);
  }

  if (!req.body) {
    throw new RequestBodyInvalidJsonError();
  }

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

  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new RequestBodyInvalidJsonError();
  }
}
