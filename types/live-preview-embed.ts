import type { ThemeEditorState } from "@/types/editor";

// Keep in sync with public/live-preview-embed-script.js ZTHEME_MESSAGE
export const MESSAGE = {
  PING: "ZTHEME_PING",
  PONG: "ZTHEME_PONG",
  CHECK_SHADCN: "ZTHEME_CHECK_SHADCN",
  SHADCN_STATUS: "ZTHEME_SHADCN_STATUS",
  THEME_UPDATE: "ZTHEME_THEME_UPDATE",
  THEME_APPLIED: "ZTHEME_THEME_APPLIED",
  EMBED_LOADED: "ZTHEME_EMBED_LOADED",
  EMBED_ERROR: "ZTHEME_EMBED_ERROR",
} as const;

export type MessageType = (typeof MESSAGE)[keyof typeof MESSAGE];

export interface ShadcnStatusPayload {
  supported: boolean;
}

export interface ThemeUpdatePayload {
  themeState: ThemeEditorState;
}

export type EmbedMessage =
  | { type: typeof MESSAGE.PING }
  | { type: typeof MESSAGE.PONG }
  | { type: typeof MESSAGE.CHECK_SHADCN }
  | { type: typeof MESSAGE.SHADCN_STATUS; payload: ShadcnStatusPayload }
  | { type: typeof MESSAGE.THEME_UPDATE; payload: ThemeUpdatePayload }
  | { type: typeof MESSAGE.THEME_APPLIED }
  | { type: typeof MESSAGE.EMBED_LOADED }
  | { type: typeof MESSAGE.EMBED_ERROR; payload: { error: string } };

export type IframeStatus =
  | "unknown"
  | "checking"
  | "connected"
  | "supported"
  | "unsupported"
  | "missing"
  | "error";
