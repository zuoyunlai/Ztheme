export const TABS = ["colors", "typography", "other", "ai"] as const;
export const DEFAULT_TAB = TABS[0];
export type ControlTab = (typeof TABS)[number];
