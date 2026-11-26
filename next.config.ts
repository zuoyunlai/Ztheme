import { type NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * PGlite 只能在 Node 运行时跑，但它内部依赖 node:fs / node:module。
   * instrumentation.ts 会被编译两份（node + edge），那个 `await import("./db/pglite")`
   * 即便有 NEXT_RUNTIME 运行期守卫，webpack 仍会把它跟到 edge bundle 里，
   * next build 于是报 UnhandledSchemeError: node:fs。
   * edge 侧根本不会执行到这段，所以直接把这两个包在 edge 目标里换成空模块。
   */
  webpack: (config, { nextRuntime }) => {
    if (nextRuntime === "edge") {
      config.resolve = config.resolve ?? {};
      config.resolve.alias = {
        ...(config.resolve.alias ?? {}),
        "@electric-sql/pglite": false,
        "drizzle-orm/pglite": false,
        "drizzle-orm/pglite/migrator": false,
        // 真实 Postgres 的驱动同理：pg 依赖 node:net/node:tls，edge 侧走不到却会被跟随
        pg: false,
        "drizzle-orm/node-postgres": false,
        "drizzle-orm/node-postgres/migrator": false,
      };
    }

    return config;
  },
  turbopack: {
      rules: {
        '*.svg': {
          loaders: [
            {
              loader: '@svgr/webpack',
              options: {
                icon: true,
              },
            },
          ],
        as: '*.js',
      },
    },
  },
};

export default nextConfig;
