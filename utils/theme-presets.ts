import type { ThemePreset } from "../types/theme";
import rawPresets from "../data/theme-presets.json";
import { applyCjkFallbacks } from "./preset-fonts";

/**
 * 预设数据在 `data/theme-presets.json`，这里只做加载与 CJK 回填。
 *
 * 为什么把 3609 行 TS 对象迁到 JSON：预设是数据，不是逻辑；放在 TS 里会
 * 让每次新增/改色都变成一次大文件 diff，评审与冲突成本都高。JSON 也是
 * `check:presets`、registry 生成与导出脚本共同消费的稳定格式。
 *
 * 字体栈仍统一在导出时补中文回退：判定（CJK ready / verified）与真正写进
 * CSS 的必须是同一个栈。
 */
const RAW_PRESETS = rawPresets as Record<string, ThemePreset>;

export const defaultPresets: Record<string, ThemePreset> = applyCjkFallbacks(RAW_PRESETS);
