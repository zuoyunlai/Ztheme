"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Search, X } from "lucide-react";
import ColorPicker from "@/components/editor/color-picker";
import ControlSection from "@/components/editor/control-section";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { TooltipWrapper } from "@/components/tooltip-wrapper";
import { cn } from "@/lib/utils";
import { FocusColorId, useColorControlFocus } from "@/store/color-control-focus-store";
import { ThemeStyleProps } from "@/types/theme";
import { COLOR_TOKEN_GROUPS } from "@/utils/color-token-meta";

type ColorEntry = {
  key: keyof ThemeStyleProps;
  name: FocusColorId;
  label: string;
};

type ColorGroup = {
  title: string;
  expanded?: boolean;
  colors: ColorEntry[];
};

// 分组顺序与中文标签来自统一 token 元数据；name 直接复用规范化后的 key
const COLOR_GROUPS: ColorGroup[] = COLOR_TOKEN_GROUPS.map((group) => ({
  ...group,
  colors: group.colors.map((color) => ({
    key: color.key,
    name: color.key,
    label: color.label,
  })),
}));

// Maps sidebar color keys to their base counterparts
const SIDEBAR_SYNC_MAP: Partial<Record<keyof ThemeStyleProps, keyof ThemeStyleProps>> = {
  sidebar: "background",
  "sidebar-foreground": "foreground",
  "sidebar-primary": "primary",
  "sidebar-primary-foreground": "primary-foreground",
  "sidebar-accent": "accent",
  "sidebar-accent-foreground": "accent-foreground",
  "sidebar-border": "border",
  "sidebar-ring": "ring",
};

// Reverse map: base key → sidebar key
const BASE_TO_SIDEBAR_MAP = Object.fromEntries(
  Object.entries(SIDEBAR_SYNC_MAP).map(([sidebar, base]) => [base, sidebar])
) as Partial<Record<keyof ThemeStyleProps, keyof ThemeStyleProps>>;

interface ColorsTabContentProps {
  currentStyles: ThemeStyleProps;
  updateStyle: <K extends keyof ThemeStyleProps>(key: K, value: ThemeStyleProps[K]) => void;
  updateStyles: (updates: Partial<ThemeStyleProps>) => void;
  /** 审计页深链目标（?highlight=）：自动展开所在分组并高亮该控件 */
  highlight?: string | null;
}

export function ColorsTabContent({
  currentStyles,
  updateStyle,
  updateStyles,
  highlight = null,
}: ColorsTabContentProps) {
  const [search, setSearch] = useState("");
  const [sidebarSyncEnabled, setSidebarSyncEnabled] = useState(false);

  // 深链定位：找到目标令牌所在分组，展开它，再把控件滚进视野并高亮 3 秒
  const { focusColor } = useColorControlFocus();
  const targetName = (highlight ?? null) as FocusColorId | null;
  const targetGroup = useMemo(
    () => (targetName ? COLOR_GROUPS.find((group) => group.colors.some((c) => c.name === targetName)) : undefined),
    [targetName]
  );

  useEffect(() => {
    if (!targetName || !targetGroup) return;
    // 等分组展开、控件挂载（registerColor）之后再定位
    const timer = setTimeout(() => focusColor(targetName), 350);
    return () => clearTimeout(timer);
  }, [targetName, targetGroup, focusColor]);

  // Sync all sidebar colors to their base counterparts in a single batch
  const syncSidebarToBase = useCallback(() => {
    const updates: Partial<ThemeStyleProps> = {};
    for (const [sidebarKey, baseKey] of Object.entries(SIDEBAR_SYNC_MAP)) {
      const baseValue = currentStyles[baseKey as keyof ThemeStyleProps];
      if (baseValue !== undefined) {
        (updates as Record<string, unknown>)[sidebarKey] = baseValue;
      }
    }
    updateStyles(updates);
  }, [currentStyles, updateStyles]);

  const toggleSidebarSync = useCallback(() => {
    setSidebarSyncEnabled((prev) => !prev);
  }, []);

  // Sync sidebar colors when toggle is turned on
  useEffect(() => {
    if (sidebarSyncEnabled) {
      syncSidebarToBase();
    }
    // Only run when sync is toggled on, not when syncSidebarToBase changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sidebarSyncEnabled]);

  // Keep sidebar in sync when base colors change while sync is enabled
  const wrappedUpdateStyle = useCallback(
    <K extends keyof ThemeStyleProps>(key: K, value: ThemeStyleProps[K]) => {
      // If sync is on and a base color changed, batch both updates together
      if (sidebarSyncEnabled && key in BASE_TO_SIDEBAR_MAP) {
        const sidebarKey = BASE_TO_SIDEBAR_MAP[key]!;
        updateStyles({
          [key]: value,
          [sidebarKey]: value,
        } as Partial<ThemeStyleProps>);
      } else {
        updateStyle(key, value);
      }
    },
    [updateStyle, updateStyles, sidebarSyncEnabled]
  );

  const filteredGroups = useMemo(() => {
    if (!search.trim()) return COLOR_GROUPS;

    const query = search.toLowerCase();
    return COLOR_GROUPS.map((group) => ({
      ...group,
      expanded: true,
      colors: group.colors.filter(
        (c) =>
          c.label.toLowerCase().includes(query) ||
          c.name.toLowerCase().includes(query) ||
          group.title.toLowerCase().includes(query)
      ),
    })).filter((group) => group.colors.length > 0);
  }, [search]);

  return (
    <div className="flex min-h-0 h-full flex-col">
      <div className="px-4 pb-3">
        <div className="bg-muted/50 flex items-center gap-2.5 rounded-lg border-[length:var(--border-width)] px-3">
          <Search className="text-muted-foreground size-4 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索颜色…"
            className="text-foreground placeholder:text-muted-foreground h-9 min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="text-muted-foreground hover:text-foreground shrink-0 transition-colors"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1 px-4">
        {filteredGroups.length === 0 && (
          <p className="text-muted-foreground py-8 text-center text-xs">未找到颜色</p>
        )}
        {filteredGroups.map((group) => (
          <ControlSection
            key={group.title}
            title={group.title}
            expanded={group.expanded}
            forceExpand={group === targetGroup}
            headerAction={
              group.colors.some((color) => color.key === "sidebar") ? (
                <TooltipWrapper
                  label="将侧栏颜色同步到对应的基础色（例如 侧栏背景 → 背景）"
                  asChild
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={toggleSidebarSync}
                    className={cn(
                      "group h-auto px-1.5 py-0.5 text-[11px]",
                      sidebarSyncEnabled
                        ? "bg-accent text-accent-foreground"
                        : "text-muted-foreground"
                    )}
                  >
                    <RefreshCw
                      className={cn(
                        "size-3 transition-all group-hover:scale-110",
                        sidebarSyncEnabled && "animate-none"
                      )}
                    />
                    <span className="uppercase tracking-wider">
                      {sidebarSyncEnabled ? "同步开启" : "Sync"}
                    </span>
                  </Button>
                </TooltipWrapper>
              ) : undefined
            }
          >
            {group.colors.map((color) => (
              <ColorPicker
                key={color.name}
                name={color.name}
                color={currentStyles[color.key] as string}
                onChange={(value) => wrappedUpdateStyle(color.key, value as ThemeStyleProps[typeof color.key])}
                label={color.label}
              />
            ))}
          </ControlSection>
        ))}
      </ScrollArea>
    </div>
  );
}
