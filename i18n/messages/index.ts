import { zhCN } from "./zh-CN";
import { en } from "./en";
import type { Locale } from "../config";

export const MESSAGES: Record<Locale, Record<string, string>> = {
  "zh-CN": zhCN,
  en,
};

export { zhCN, en };
export type { MessageKey } from "./zh-CN";
