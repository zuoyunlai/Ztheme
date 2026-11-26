import { config } from "dotenv";
import { connect } from "node:net";

config({ path: ".env.local" });

function portInUse(port = 3001): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    socket.setTimeout(800);
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("timeout", () => resolve(false));
    socket.once("error", () => resolve(false));
  });
}

async function main() {
  const id = process.argv[2];
  if (!id) {
    console.error("用法：npm run webhook:replay -- <死信 ID>");
    process.exit(1);
  }

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL 未配置");

  const globalRef = globalThis as typeof globalThis & { __zthemeDb?: unknown };
  let close = async () => {};

  if (url.startsWith("pglite:")) {
    if (await portInUse()) {
      throw new Error("本地 PGlite 重放前请先停止 dev server，避免两个进程同时写库");
    }
    const { openPglite } = await import("../db/pglite");
    const { client, db } = openPglite(url);
    globalRef.__zthemeDb = db;
    close = () => client.close();
  } else if (/^postgres(ql)?:\/\//.test(url)) {
    const { openPostgres } = await import("../db/postgres");
    const { db, close: closePostgres } = openPostgres(url);
    globalRef.__zthemeDb = db;
    close = closePostgres;
  }

  try {
    const { replayPolarWebhookDeadLetter } = await import("../lib/webhook-dead-letter");
    const result = await replayPolarWebhookDeadLetter(id);
    console.log(result === "replayed" ? `[webhook] 已重放：${id}` : `[webhook] 此前已重放：${id}`);
  } finally {
    await close();
  }
}

main().catch((error) => {
  console.error("[webhook] 重放失败：", error);
  process.exit(1);
});
