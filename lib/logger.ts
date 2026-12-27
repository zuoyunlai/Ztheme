type LogFields = Record<string, unknown>;

function formatFields(fields?: LogFields): string {
  if (!fields) return "";
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  if (entries.length === 0) return "";
  try {
    return " " + JSON.stringify(Object.fromEntries(entries));
  } catch {
    return " [unserializable context]";
  }
}

export type Logger = {
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
};

/**
 * 轻量结构化日志：统一 `[scope] message {json}` 形态，便于按模块过滤与把
 * 上下文（route/action/orderNo 等）带进日志。只做 console 输出，不依赖 Sentry，
 * 服务端与客户端模块都可安全使用；需要上报 Sentry 的服务端错误仍走
 * lib/shared.ts 的 logError（内部已接入 Sentry）。
 */
export function createLogger(scope: string): Logger {
  const prefix = `[${scope}]`;
  return {
    info(message, fields) {
      console.log(`${prefix} ${message}${formatFields(fields)}`);
    },
    warn(message, fields) {
      console.warn(`${prefix} ${message}${formatFields(fields)}`);
    },
    error(message, fields) {
      console.error(`${prefix} ${message}${formatFields(fields)}`);
    },
  };
}
