import assert from "node:assert/strict";
import test from "node:test";

type RequestBody = Pick<Request, "headers" | "body">;

function streamedBody(text: string, chunkSize = 1024): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(controller) {
      for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        controller.enqueue(bytes.slice(offset, offset + chunkSize));
      }
      controller.close();
    },
  });
}

test("超过上限的 chunked 请求体在读取阶段就被拒绝", async () => {
  const { readJsonWithLimit } = await import("../lib/read-json-with-limit");

  const body = streamedBody(JSON.stringify({ text: "x".repeat(4096) }));
  const req = { headers: new Headers(), body } as RequestBody;

  await assert.rejects(
    () => readJsonWithLimit(req, 1024),
    (error: unknown) => (error as Error).name === "RequestBodyTooLargeError"
  );
});

test("有 content-length 时不用读流就拒绝", async () => {
  const { readJsonWithLimit } = await import("../lib/read-json-with-limit");

  const headers = new Headers({ "content-length": "2048" });
  // body 故意给空流：实现若先读流，这个用例会以 JSON 错误而不是超限错误失败
  const req = { headers, body: streamedBody("{}") } as RequestBody;

  await assert.rejects(
    () => readJsonWithLimit(req, 1024),
    (error: unknown) => (error as Error).name === "RequestBodyTooLargeError"
  );
});

test("合法 JSON 正常返回，非法 JSON 有独立错误", async () => {
  const { readJsonWithLimit } = await import("../lib/read-json-with-limit");

  const ok = { headers: new Headers(), body: streamedBody('{"a":1}') } as RequestBody;
  assert.deepEqual(await readJsonWithLimit(ok, 1024), { a: 1 });

  const broken = { headers: new Headers(), body: streamedBody("{oops") } as RequestBody;
  await assert.rejects(
    () => readJsonWithLimit(broken, 1024),
    (error: unknown) => (error as Error).name === "RequestBodyInvalidJsonError"
  );
});

test("readJsonBody 把超限与非法 JSON 统一映射为 ValidationError", async () => {
  const { readJsonBody } = await import("../lib/read-json-with-limit");

  const tooLarge = { headers: new Headers(), body: streamedBody("x".repeat(64)) } as RequestBody;
  await assert.rejects(
    () => readJsonBody(tooLarge, 16, { tooLargeMessage: "请求体过大，请缩短对话" }),
    (error: unknown) =>
      (error as Error).name === "ValidationError" &&
      (error as Error).message === "请求体过大，请缩短对话"
  );

  const broken = { headers: new Headers(), body: streamedBody("{oops") } as RequestBody;
  await assert.rejects(
    () => readJsonBody(broken, 1024),
    (error: unknown) =>
      (error as Error).name === "ValidationError" &&
      (error as Error).message === "请求体不是合法 JSON"
  );

  const ok = { headers: new Headers(), body: streamedBody('{"a":1}') } as RequestBody;
  assert.deepEqual(await readJsonBody(ok, 1024), { a: 1 });
});

test("文本读取保留原始内容，同样按字节上限拦截", async () => {
  const { readTextWithLimit } = await import("../lib/read-json-with-limit");

  const ok = {
    headers: new Headers(),
    body: streamedBody("app_id=1&out_trade_no=ZT1"),
  } as RequestBody;
  assert.equal(await readTextWithLimit(ok, 1024), "app_id=1&out_trade_no=ZT1");

  const tooLarge = { headers: new Headers(), body: streamedBody("x".repeat(64)) } as RequestBody;
  await assert.rejects(
    () => readTextWithLimit(tooLarge, 16),
    (error: unknown) => (error as Error).name === "RequestBodyTooLargeError"
  );
});
