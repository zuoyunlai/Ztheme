import { CopyButton } from "@/components/copy-button";
import { TooltipWrapper } from "@/components/tooltip-wrapper";
import { Button } from "@/components/ui/button";
import { useColorControlFocus } from "@/store/color-control-focus-store";
import { ThemeEditorPreviewProps } from "@/types/theme";
import { COLOR_PREVIEW_GROUPS } from "@/utils/color-token-meta";
import type { ColorTokenKey } from "@/utils/token-kinds";
import { SquarePen } from "lucide-react";

interface ColorPreviewProps {
  styles: ThemeEditorPreviewProps["styles"];
  currentMode: ThemeEditorPreviewProps["currentMode"];
}

function ColorPreviewItem({
  label,
  color,
  name,
}: {
  label: string;
  color: string;
  name: ColorTokenKey;
}) {
  const { focusColor } = useColorControlFocus();

  return (
    <div className="group/color-preview hover:bg-muted/60 relative flex items-center gap-2 rounded-md p-1 transition-colors">
      <div
        className="size-14 shrink-0 rounded-md border-[length:var(--border-width)] @max-3xl:size-12"
        style={{ backgroundColor: color }}
      />
      <div className="flex-1 space-y-1 overflow-hidden">
        <p className="line-clamp-2 text-sm leading-tight font-medium @max-3xl:text-xs">{label}</p>
        <p className="text-muted-foreground truncate font-mono text-xs">{color}</p>
      </div>

      <div className="hidden flex-col opacity-0 transition-opacity group-hover/color-preview:opacity-100 md:flex">
        <TooltipWrapper label="编辑颜色" asChild>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => focusColor(name)}
            className="size-7 @max-3xl:size-6 [&>svg]:size-3.5"
          >
            <SquarePen />
          </Button>
        </TooltipWrapper>
        <CopyButton textToCopy={color} className="size-7 @max-3xl:size-6" />
      </div>
    </div>
  );
}

const ColorPreview = ({ styles, currentMode }: ColorPreviewProps) => {
  const modeStyles = styles?.[currentMode];
  if (!modeStyles) {
    return null;
  }

  return (
    <div className="@container grid grid-cols-1 gap-4 md:gap-8">
      {COLOR_PREVIEW_GROUPS.map((group) => (
        <div key={group.title} className="space-y-4 @max-3xl:space-y-2">
          <h3 className="text-muted-foreground text-sm font-semibold">{group.title}</h3>
          <div className="grid grid-cols-1 gap-4 @sm:grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4">
            {group.colors.map((color) => (
              <ColorPreviewItem
                key={color.key}
                label={color.label}
                color={modeStyles[color.key]}
                name={color.key}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

export default ColorPreview;
