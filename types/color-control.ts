import type { ColorTokenKey } from "@/utils/token-kinds";

/** 颜色控制面板可聚焦的令牌 id。放在 types 里，避免 types 反向依赖 store。 */
export type FocusColorId = ColorTokenKey;
