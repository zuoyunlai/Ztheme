export const AI_PROMPT_CHARACTER_LIMIT = 1000;

export const DEBOUNCE_DELAY = 50;

/**
 * 免费额度按功能分档。
 *
 * 为什么不是「所有 AI 功能共用 5 次」：
 * - 「生成主题」是产品的核心价值，用户必须有足够次数判断它好不好用；
 * - 其余都是辅助功能（润色、解释、提取、标签、品牌推导），一次性调用，
 *   成本比生成低一个量级；
 * - 如果辅助功能完全不给试，免费用户根本不知道它们存在，也就不会为它们付费。
 */
export const AI_GENERATE_FREE_LIMIT = 3;

/** 每个辅助 AI 功能的免费体验次数（各 1 次）。 */
export const AI_HELPER_FREE_LIMIT = 1;

/**
 * @deprecated 旧版单一额度。仅为兼容尚未迁移的调用点保留，
 * 新代码请用 AI_GENERATE_FREE_LIMIT / AI_HELPER_FREE_LIMIT 或 AI_FEATURE_QUOTA。
 */
export const AI_REQUEST_FREE_TIER_LIMIT = AI_GENERATE_FREE_LIMIT;

export const MAX_IMAGE_FILES = 5;
export const MAX_IMAGE_FILE_SIZE = 4 * 1024 * 1024; // 4MB
export const MAX_SVG_FILE_SIZE = 1 * 1024 * 1024; // 1MB

// Uploaded images are inlined as base64 in every chat request, so they are downscaled and
// re-encoded before being attached to keep the payload under the serverless body limit.
export const MAX_IMAGE_DIMENSION = 1536; // px, longest edge
export const TARGET_IMAGE_BYTES = 300 * 1024; // encoded bytes, ~400KB once base64'd

// Serverless functions reject request bodies larger than 4.5MB before they ever run, so the
// chat history is kept comfortably below that.
export const MAX_CHAT_REQUEST_BYTES = 3.5 * 1024 * 1024;

export const MAX_FREE_THEMES = 10;

export const COMMUNITY_THEMES_PAGE_SIZE = 20;

export const COMMUNITY_THEME_TAGS = [
  "colorful",
  "minimal",
  "professional",
  "playful",
  "warm",
  "cool",
  "high-contrast",
  "pastel",
  "earthy",
  "neon",
  "retro",
  "futuristic",
  "nature",
  "monochrome",
  "vibrant",
  "elegant",
  "bold",
  "soft",
  "gradient",
  "flat",
  "glassmorphism",
  "neumorphism",
  "brutalist",
  "corporate",
  "startup",
  "dashboard",
  "e-commerce",
  "portfolio",
  "blog",
  "saas",
  "landing-page",
  "ocean",
  "sunset",
  "forest",
  "candy",
  "midnight",
  "nordic",
  "tropical",
  "autumn",
  "winter",
  "spring",
  "cyberpunk",
  "vintage",
  "art-deco",
  "industrial",
  "zen",
  "accessible",
  "romantic",
  "geometric",
] as const;

export const MAX_TAGS_PER_THEME = 5;

/** 专业版时长包：一次购买 30 天，¥30；不自动续费。 */
export const PRO_PACK_DAYS = 30;
export const PRO_PACK_PRICE_CENTS = 3000;
/** 订单未支付的有效期：过期后关单，避免长期挂起的订单被重复支付。 */
export const PAYMENT_ORDER_TTL_MINUTES = 30;

// OAuth 2.0 Token Expiry
export const OAUTH_ACCESS_TOKEN_EXPIRY_SECONDS = 60 * 60; // 1 hour
export const OAUTH_REFRESH_TOKEN_EXPIRY_SECONDS = 60 * 60 * 24 * 30; // 30 days
export const OAUTH_AUTHORIZATION_CODE_EXPIRY_SECONDS = 60 * 10; // 10 minutes
