import { PluginKey } from "@tiptap/pm/state";
import { ReactRenderer } from "@tiptap/react";
import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
import tippy from "tippy.js";
import { MentionList, type MentionListProps, type MentionListRef } from "@/components/editor/mention-list"; // We'll create this component next
import { useThemePresetStore } from "@/store/theme-preset-store"; // Import the theme store
import {
  CURRENT_THEME_MENTION_ID,
  CURRENT_THEME_MENTION_LABEL,
} from "@/utils/ai/current-theme-mention";

type MentionItem = { id: string; label?: string };

/** 显式建 key：@tiptap/extension-mention 的 options 里不会自动挂 pluginKey（默认走 SuggestionPluginKey），
想让外面判断「提词弹层是否打开」就必须自己传一个可引用的 key。 */
export const mentionPluginKey = new PluginKey("mentionSuggestions");

export const suggestion = {
  pluginKey: mentionPluginKey,
  // v3 默认只允许「行首或空格后」触发 @；v2 默认任意位置都能触发，这里还原旧行为。
  allowedPrefixes: null,
  items: ({ query }: { query: string }): MentionItem[] => {
    // Get all presets from the store
    const allPresets = useThemePresetStore.getState().getAllPresets();

    // Convert presets object to the required array format { id: string, label: string }
    const themeItems = Object.entries(allPresets).map(([id, preset]) => ({
      id: id, // Use the preset key as the id
      label: preset.label, // Use the preset label
    }));

    // Filter based on the query
    return themeItems
      .filter((item) => {
        const labelWithoutSpaces =
          item.label?.replace(/\s+/g, "").toLowerCase() || "";
        const queryWithoutSpaces = query.replace(/\s+/g, "").toLowerCase();
        return labelWithoutSpaces.includes(queryWithoutSpaces);
      })
      .slice(0, 7)
      .concat({ id: CURRENT_THEME_MENTION_ID, label: CURRENT_THEME_MENTION_LABEL }); // Limit to 5 suggestions
  },

  render: () => {
    let component: ReactRenderer<MentionListRef, MentionListProps> | null = null;
    let popup: ReturnType<typeof tippy> | null = null;
    // v3 的 SuggestionProps 里 clientRect 是可选的，弹层锚点改为 decorationNode（包住 @ 的 span）。
    // 用 currentProps 保存最新 props，tippy 每次定位都重新取值，避免拿旧坐标。
    let currentProps: SuggestionProps<MentionItem> | null = null;

    const getReferenceClientRect = () => {
      const rect = currentProps?.clientRect?.();
      if (rect) return rect;
      const node = currentProps?.decorationNode as Element | null | undefined;
      return node?.getBoundingClientRect() ?? new DOMRect(0, 0, 0, 0);
    };

    return {
      onStart: (props: SuggestionProps<MentionItem>) => {
        currentProps = props;
        component = new ReactRenderer<MentionListRef, MentionListProps>(MentionList, {
          props,
          editor: props.editor,
        });

        if (!props.clientRect && !props.decorationNode) {
          return;
        }

        popup = tippy("body", {
          getReferenceClientRect,
          appendTo: () => document.body,
          content: component.element,
          showOnCreate: true,
          interactive: true,
          trigger: "manual",
          placement: "bottom-start",
        });
      },

      onUpdate(props: SuggestionProps<MentionItem>) {
        currentProps = props;
        component?.updateProps(props);

        if (!props.clientRect && !props.decorationNode) {
          return;
        }

        popup?.[0]?.setProps({
          getReferenceClientRect,
        });
      },

      onKeyDown(props: SuggestionKeyDownProps) {
        if (props.event.key === "Escape") {
          popup?.[0]?.hide();
          return true;
        }

        return component?.ref?.onKeyDown(props) ?? false;
      },

      onExit() {
        popup?.[0]?.destroy();
        component?.destroy();
        popup = null;
        component = null;
        currentProps = null;
      },
    };
  },
};
