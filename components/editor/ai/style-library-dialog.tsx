"use client";

import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/revola";
import { AI_STYLE_CATEGORIES, AI_STYLES } from "@/utils/ai/styles";

/**
 * AI 风格库：四类、20 套。
 *
 * 只负责选风格并把 prompt 交给调用方；身份、额度、限流仍走现有生成入口。
 */
export function StyleLibraryDialog({
  open,
  onOpenChange,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (prompt: string) => void;
}) {
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="flex max-h-[85vh] flex-col gap-0 overflow-hidden sm:max-w-3xl">
        <ResponsiveDialogHeader className="shrink-0 px-6 pt-6 pb-3">
          <ResponsiveDialogTitle>风格库</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            选一种视觉方向，AI 会按对应的圆角、边框、阴影与字体约束生成主题。
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <div className="space-y-6 overflow-y-auto px-6 pb-8">
          {AI_STYLE_CATEGORIES.map((category) => {
            const styles = AI_STYLES.filter((style) => style.category === category.id);
            return (
              <section key={category.id} className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold">{category.label}</h3>
                  <p className="text-muted-foreground text-xs">{category.hint}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {styles.map((style) => (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() => {
                        onSelect(style.prompt);
                        onOpenChange(false);
                      }}
                      className="bg-card hover:bg-accent focus-visible:ring-ring rounded-lg border-[length:var(--border-width)] p-3 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
                    >
                      <span className="block text-sm font-medium">{style.label}</span>
                      <span className="text-muted-foreground mt-1 block text-xs leading-relaxed">
                        {style.summary}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
