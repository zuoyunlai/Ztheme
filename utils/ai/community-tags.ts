import { COMMUNITY_THEME_TAGS, MAX_TAGS_PER_THEME } from "@/lib/constants";
import type { ThemeStyles } from "@/types/theme";

const KEY_TOKENS = [
  "background",
  "foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "accent",
  "muted",
  "border",
  "radius",
  "font-sans",
  "font-serif",
  "font-mono",
] as const;

export type CommunityTagInput = {
  name: string;
  allowedTags: string[];
  light: Record<string, string>;
  dark: Record<string, string>;
};

function pickTokens(tokens: Record<string, string>): Record<string, string> {
  const picked: Record<string, string> = {};
  for (const key of KEY_TOKENS) {
    if (tokens[key] !== undefined) picked[key] = String(tokens[key]).slice(0, 80);
  }
  return picked;
}

export function buildCommunityTagInput(themeName: string, styles: ThemeStyles): CommunityTagInput {
  return {
    name: themeName.slice(0, 80),
    allowedTags: [...COMMUNITY_THEME_TAGS],
    light: pickTokens(styles.light),
    dark: pickTokens(styles.dark),
  };
}

/** 模型给的标签不可信：只留合法值、去重、截到上限。 */
export function sanitizeSuggestedTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const legal = new Set<string>(COMMUNITY_THEME_TAGS);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of tags) {
    if (typeof value !== "string") continue;
    const tag = value.trim();
    if (!legal.has(tag) || seen.has(tag)) continue;
    seen.add(tag);
    result.push(tag);
    if (result.length >= Math.min(3, MAX_TAGS_PER_THEME)) break;
  }
  return result;
}
