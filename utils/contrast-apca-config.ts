/**
 * APCA 配置层：把 data/preset-checks.json 的 apca 段翻译成可用的门禁逻辑。
 *
 * 为什么单独一层：utils/contrast-apca.ts 刻意不 import 任何带 `@/` 别名的模块，
 * 这样它能被纯 node 直接跑测试；读取 PRESET_CHECKS 的事放在这里。
 */
import { PRESET_CHECKS } from "./preset-rules";
import {
  evaluateThemeContrastApca,
  APCA_MIN_LC_BODY,
  type ApcaFinding,
  type ContrastPair,
  type MinLcResolver,
} from "./contrast-apca";

export const APCA_CONFIG = PRESET_CHECKS.apca ?? {};

/** 按 pairRoles → roles 解析某个配对（形如 "primary/primary-foreground"）的 Lc 门槛。 */
export const minLcForPair: MinLcResolver = (pairKey: string): number => {
  const roleId = APCA_CONFIG.pairRoles?.[pairKey];
  const role = (APCA_CONFIG.roles ?? []).find((r) => r.id === roleId);
  return role?.minLc ?? APCA_CONFIG.minLc ?? APCA_MIN_LC_BODY;
};

/** 按站点契约 + 角色表跑一遍 APCA，返回 WCAG 已放行但感知不达标的配对。 */
export function summarizeThemeContrastApca(
  styles: { light?: Record<string, unknown>; dark?: Record<string, unknown> } | undefined
): ApcaFinding[] {
  return evaluateThemeContrastApca(styles, PRESET_CHECKS.pairs as ContrastPair[], minLcForPair);
}
