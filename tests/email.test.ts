import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

import { isEmailConfigured, sendEmail } from "../lib/email";

function restoreEnv(name: string, previous: string | undefined) {
  if (previous === undefined) delete process.env[name];
  else process.env[name] = previous;
}

test("未配置 webhook 时明确拒绝，而不是静默丢邮件", async () => {
  const previous = process.env.AUTH_EMAIL_WEBHOOK_URL;
  delete process.env.AUTH_EMAIL_WEBHOOK_URL;
  try {
    assert.equal(isEmailConfigured(), false);
    await assert.rejects(
      () => sendEmail({ to: "a@example.com", subject: "x", text: "y" }),
      /AUTH_EMAIL_WEBHOOK_URL/
    );
  } finally {
    restoreEnv("AUTH_EMAIL_WEBHOOK_URL", previous);
  }
});

test("sendEmail 把 from/to/subject/text 发到 webhook，并带 bearer token", async (t) => {
  const received: { auth?: string; body?: unknown } = {};
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      received.auth = req.headers.authorization;
      received.body = JSON.parse(raw);
      res.writeHead(204).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;

  const previousUrl = process.env.AUTH_EMAIL_WEBHOOK_URL;
  const previousToken = process.env.AUTH_EMAIL_WEBHOOK_TOKEN;
  const previousFrom = process.env.AUTH_EMAIL_FROM;
  process.env.AUTH_EMAIL_WEBHOOK_URL = `http://127.0.0.1:${port}/send`;
  process.env.AUTH_EMAIL_WEBHOOK_TOKEN = "test-token";
  process.env.AUTH_EMAIL_FROM = "Ztheme <no-reply@example.com>";

  t.after(async () => {
    restoreEnv("AUTH_EMAIL_WEBHOOK_URL", previousUrl);
    restoreEnv("AUTH_EMAIL_WEBHOOK_TOKEN", previousToken);
    restoreEnv("AUTH_EMAIL_FROM", previousFrom);
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  await sendEmail({
    to: "user@example.com",
    subject: "验证你的 Ztheme 邮箱",
    text: "点击链接验证",
    html: "<p>点击链接验证</p>",
  });

  assert.equal(received.auth, "Bearer test-token");
  assert.deepEqual(received.body, {
    from: "Ztheme <no-reply@example.com>",
    to: "user@example.com",
    subject: "验证你的 Ztheme 邮箱",
    text: "点击链接验证",
    html: "<p>点击链接验证</p>",
  });
});

test("webhook 非 2xx 时抛出，注册不会假装成功", async (t) => {
  const server = createServer((_req, res) => {
    res.writeHead(500).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;

  const previous = process.env.AUTH_EMAIL_WEBHOOK_URL;
  process.env.AUTH_EMAIL_WEBHOOK_URL = `http://127.0.0.1:${port}/send`;
  t.after(async () => {
    restoreEnv("AUTH_EMAIL_WEBHOOK_URL", previous);
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  await assert.rejects(
    () => sendEmail({ to: "a@example.com", subject: "x", text: "y" }),
    /HTTP 500/
  );
});
