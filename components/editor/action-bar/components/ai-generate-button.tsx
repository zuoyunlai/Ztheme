import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface AIGenerateButtonProps {
  onClick: () => void;
}

export function AIGenerateButton({ onClick }: AIGenerateButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          aria-label="用 AI 生成主题"
          variant="ghost"
          size="sm"
          onClick={onClick}
          className="h-8 px-2 gap-1.5 text-muted-foreground hover:text-foreground hover:bg-accent/50"
        >
          <Sparkles className="size-3.5" />
          <span className="text-sm hidden md:block animate-text bg-gradient-to-r from-muted-foreground via-foreground to-muted-foreground bg-[200%_auto] bg-clip-text text-transparent">
            生成
          </span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>用 AI 生成主题</TooltipContent>
    </Tooltip>
  );
}
