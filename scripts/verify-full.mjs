#!/usr/bin/env node
/**
 * 推送前的完整门禁：verify + 生产构建。
 *
 * 为什么不是 package.json 里直接串两条：`next build` 会重写 .next，而
 * 正在跑的 `next dev` 也用 .next——两者同时存在时 dev 会立刻吐 500
 * （_buildManifest.js.tmp ENOENT）。2026-11-26 就这么踩过一次。
 *
 * 所以这里先探端口：dev 在跑就只跑 verify，并明确说明跳过了构建，
 * 而不是偷偷跳过或把 dev 撞坏。需要完整构建时先停 dev。
 */
import { execSync } from "node:child_process";
import { createConnection } from "node:net";

const DEV_PORT = Number(process.env.ZTHEME_DEV_PORT ?? 3001);

const portBusy = await new Promise((resolve) => {
  const socket = createConnection({ port: DEV_PORT, host: "127.0.0.1" });
  socket.once("connect", () => {
    socket.destroy();
    resolve(true);
  });
  socket.once("error", () => resolve(false));
  socket.setTimeout(1500, () => {
    socket.destroy();
    resolve(false);
  });
});

const run = (command) => execSync(command, { stdio: "inherit" });

run("npm run verify");

if (portBusy) {
  console.log(
    `[verify:full] 端口 ${DEV_PORT} 在监听（dev server 在跑），已跳过 next build。`
  );
  console.log("[verify:full] 原因：build 会重写 .next，与 dev 抢目录会让 dev 立刻 500。");
  console.log("[verify:full] 要跑完整构建：先停 dev，再 npm run verify:full（CI 另有 build job 兜底）。");
  process.exit(0);
}

run("npm run build");
