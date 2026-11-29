import assert from "node:assert/strict";
import test from "node:test";

import { NextRequest } from "next/server";

function formBody(values: Record<string, string>) {
  const body = new FormData();
  for (const [key, value] of Object.entries(values)) body.set(key, value);
  return body;
}

test("OAuth token 端点按 IP 限流", async () => {
  const { POST } = await import("../app/api/oauth/token/route");
  const ip = "198.51.100.23";
  let lastStatus = 0;

  for (let i = 0; i < 121; i += 1) {
    const response = await POST(
      new NextRequest("http://localhost/api/oauth/token", {
        method: "POST",
        headers: { "x-forwarded-for": ip },
        body: formBody({ grant_type: "password" }),
      })
    );
    lastStatus = response.status;
  }

  assert.equal(lastStatus, 429);
});

test("OAuth authorize POST 按 IP 限流", async () => {
  const { POST } = await import("../app/api/oauth/authorize/route");
  const ip = "198.51.100.24";
  let lastStatus = 0;

  for (let i = 0; i < 61; i += 1) {
    const response = await POST(
      new NextRequest("http://localhost/api/oauth/authorize", {
        method: "POST",
        headers: { "x-forwarded-for": ip },
        body: formBody({}),
      })
    );
    lastStatus = response.status;
  }

  assert.equal(lastStatus, 429);
});
