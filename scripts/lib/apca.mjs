/**
 * APCA / WCAG 色彩数学入口（门禁脚本侧）。
 *
 * 数学已统一到 utils/color-core.mjs：本文件与 utils/contrast-apca.ts 只是
 * 同一份实现的两个导出面，不再各自维护解析器。data/apca-parity.json 仍作为
 * 回归快照 + 外部参考值锚点，防止 color-core.mjs 自身漂移。
 */
export {
  APCA_MIN_LC_BODY,
  APCA_VERSION,
  apcaLc,
  minLcForPair,
  toSrgb255,
  wcagRatio,
} from "../../utils/color-core.mjs";
