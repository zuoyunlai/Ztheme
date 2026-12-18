import type { Server } from "node:http";
import { connect } from "node:net";

/** 关掉假站点：先掐掉所有残留连接，再等 close 事件。 */
export async function closeServer(server: Server): Promise<void> {
  server.closeAllConnections?.();
  await new Promise<void>((r) => server.close(() => r()));
}

// 只做 TCP 握手就断开：不经过 HTTP handler，不会打乱用例里「首个请求」之类的计数。
function canConnect(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    const finish = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(2000, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

/**
 * 给假站点绑一个「自检可连」的回环端口，返回 base URL。
 *
 * 本机 Windows 的动态端口范围被调到 1024–15000，与 Hyper-V/WSL 的排除区间重叠，
 * `listen(0)` 偶尔会分到一个 bind 成功但连接被拒的端口（全套 verify 并行跑时出现过）。
 * 让测试吃这个环境抖动没有诊断价值：连不上就关掉换个端口重来，同一个 server 可以反复重绑。
 */
export async function listenReachable(server: Server, attempts = 4): Promise<string> {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        server.off("error", reject);
        resolve();
      });
    });
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    if (await canConnect(port)) return "http://127.0.0.1:" + port;
    await closeServer(server);
  }
  throw new Error("假站点连续 " + attempts + " 个端口都不可达（本机回环端口被系统占用）");
}
