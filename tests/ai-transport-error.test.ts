import assert from "node:assert/strict";
import test from "node:test";

import { parseAiSdkTransportError } from "../lib/ai/parse-ai-sdk-transport-error";

/**
 * AI SDK 的 DefaultChatTransport 在非 2xx 时把 response.text() 塞进
 * Error.message——于是服务端的 `{code,message,status}` JSON 变成一段字符串。
 * 这里把它归一化回结构化结果，并过滤不在白名单里的 code。
 */

test("Error.message 是错误 JSON：还原 code/message/status/data", () => {
  const parsed = parseAiSdkTransportError(
    new Error(
      JSON.stringify({
        code: "SUBSCRIPTION_REQUIRED",
        message: "免费额度已用完",
        status: 402,
        data: { requestsRemaining: 0 },
      })
    )
  );
  assert.deepEqual(parsed, {
    code: "SUBSCRIPTION_REQUIRED",
    message: "免费额度已用完",
    status: 402,
    data: { requestsRemaining: 0 },
  });
});

test("字符串输入同样按 JSON 解析", () => {
  const parsed = parseAiSdkTransportError(
    JSON.stringify({ code: "VALIDATION_ERROR", message: "参数无效", status: 400 })
  );
  assert.equal(parsed.code, "VALIDATION_ERROR");
  assert.equal(parsed.message, "参数无效");
  assert.equal(parsed.status, 400);
});

test("未知 code 不冒充已知错误码，其余字段保留", () => {
  const parsed = parseAiSdkTransportError(
    new Error(JSON.stringify({ code: "SOMETHING_NEW", message: "自定义错误", status: 500 }))
  );
  assert.equal(parsed.code, undefined);
  assert.equal(parsed.message, "自定义错误");
  assert.equal(parsed.status, 500);
});

test("非 JSON 的 Error 保留原文，不丢信息", () => {
  assert.deepEqual(parseAiSdkTransportError(new Error("Failed to fetch")), {
    message: "Failed to fetch",
  });
});

test("非 JSON 的字符串保留原文", () => {
  assert.deepEqual(parseAiSdkTransportError("gateway timeout"), { message: "gateway timeout" });
});

test("既不是 Error 也不是字符串：返回调用方给的兜底文案", () => {
  assert.deepEqual(parseAiSdkTransportError({ weird: true }, "请稍后再试"), {
    message: "请稍后再试",
  });
  assert.deepEqual(parseAiSdkTransportError(undefined), { message: "发生了一个意外错误。" });
});

test("JSON 合法但不是对象（null/数字）：解析失败，退回原文而不是兜底", () => {
  // 原文非空时不吞掉它——排查问题时这段文本就是唯一线索。
  assert.deepEqual(parseAiSdkTransportError(new Error("null"), "兜底"), { message: "null" });
  assert.deepEqual(parseAiSdkTransportError(new Error("123")), { message: "123" });
});
