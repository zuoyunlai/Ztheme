import { defaultLightThemeStyles } from "@/config/theme";

const EXCLUDED_PREFIXES = ["font-", "shadow-", "letter-spacing", "spacing", "radius"];

function createThemeClassRegex(): RegExp {
  const tokens = Object.keys(defaultLightThemeStyles).filter(
    (token) => !EXCLUDED_PREFIXES.some((prefix) => token.startsWith(prefix))
  );

  const sortedTokens = tokens.sort((a, b) => b.length - a.length);
  const escapedTokens = sortedTokens.map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

  const pattern = `\\b(?:bg|text|border|ring|fill|stroke)-(?:${escapedTokens.join(
    "|"
  )})(?:\\/\\d{1,3})?\\b`;

  return new RegExp(pattern);
}

export const THEME_CLASS_REGEX = createThemeClassRegex();
