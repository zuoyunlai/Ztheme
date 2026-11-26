/**
 * 决定「服务端拿到的主题」要不要灌进编辑器。
 *
 * 编辑器里这份 themeState 落在 localStorage（zustand persist），所以换一台机器/另一个标签页
 * 改过主题之后，本机会一直用旧颜色，直到用户手动换预设（那才触发重新灌入）。而如果无条件
 * 每次 RSC 重渲染都灌，就会把用户没保存的编辑冲掉。
 *
 * 判据：换主题必定灌；同一个主题只在服务端 updatedAt 变新、且本地没有未保存改动时才灌。
 * updatedAt 缺失时保守不灌——宁可慢一拍，也不覆盖用户的编辑。
 */
export interface InitialThemeApplyInput {
  /** 上一次灌入时记住的主题 id（null = 还没灌过） */
  appliedThemeId: string | null;
  /** 上一次灌入时记住的服务端 updatedAt（毫秒；null = 当时没有这个值） */
  appliedUpdatedAt: number | null;
  /** 这次服务端给的 id */
  incomingThemeId: string;
  /** 这次服务端给的 updatedAt（毫秒；null = 拿不到） */
  incomingUpdatedAt: number | null;
  /** 本地是否有未保存改动 */
  hasUnsavedChanges: boolean;
}

/** 把 Date / ISO 字符串 / 毫秒数统一成毫秒；拿不到就返回 null */
export function toMillis(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isNaN(time) ? null : time;
  }
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const time = Date.parse(value);
    return Number.isNaN(time) ? null : time;
  }
  return null;
}

export function shouldApplyInitialTheme(input: InitialThemeApplyInput): boolean {
  const { appliedThemeId, appliedUpdatedAt, incomingThemeId, incomingUpdatedAt, hasUnsavedChanges } =
    input;
  // 换了一个主题：一定灌
  if (appliedThemeId !== incomingThemeId) return true;
  // 同一个主题，但没有可比的时间戳：保持现状（原本的「只灌一次」行为）
  if (appliedUpdatedAt === null || incomingUpdatedAt === null) return false;
  if (incomingUpdatedAt === appliedUpdatedAt) return false;
  // 服务端变了：本地有未保存改动时先不动它，交给用户决定
  return !hasUnsavedChanges;
}
