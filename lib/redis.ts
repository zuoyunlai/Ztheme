import { Redis } from "@upstash/redis";

/**
 * Upstash Redis 连接配置（服务端）。
 *
 * 环境变量优先使用 SDK 标准命名 UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN，
 * 同时兼容历史 Vercel KV 命名 KV_REST_API_URL / KV_REST_API_TOKEN。
 * 两组命名必须成对出现：URL 与 token 各自按上述顺序取第一个非空值。
 */
export type UpstashRedisConfig = {
  url: string;
  token: string;
};

type EnvLike = Record<string, string | undefined>;

export function getUpstashRedisConfig(env: EnvLike = process.env): UpstashRedisConfig | null {
  const url = env.UPSTASH_REDIS_REST_URL?.trim() || env.KV_REST_API_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim() || env.KV_REST_API_TOKEN?.trim();
  if (!url || !token) return null;
  return { url, token };
}

export function hasUpstashRedisConfig(env: EnvLike = process.env): boolean {
  return getUpstashRedisConfig(env) !== null;
}

let client: Redis | null = null;
let clientKey: string | null = null;

/**
 * 返回进程内共享的 Upstash Redis 客户端。
 *
 * 懒加载：模块导入时不读取凭据，未配置也能安全加载；
 * 凭据变化（测试里切换环境变量）会重建客户端，运行期则始终复用同一个实例。
 */
export function getRedis(env: EnvLike = process.env): Redis {
  const config = getUpstashRedisConfig(env);
  if (!config) {
    throw new Error(
      "未配置 Upstash Redis：请设置 UPSTASH_REDIS_REST_URL 与 UPSTASH_REDIS_REST_TOKEN（或 KV_REST_API_URL 与 KV_REST_API_TOKEN）"
    );
  }
  const configKey = `${config.url}\u0000${config.token}`;
  if (!client || clientKey !== configKey) {
    client = new Redis({ url: config.url, token: config.token });
    clientKey = configKey;
  }
  return client;
}
