import { TooltipWrapper } from "@/components/tooltip-wrapper";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Braces } from "lucide-react";

interface CodeButtonProps extends React.ComponentProps<typeof Button> {}

export function CodeButton({ className, ...props }: CodeButtonProps) {
  return (
    <TooltipWrapper label="查看主题代码" asChild>
      <Button variant="ghost" size="sm" className={cn(className)} {...props}>
        <Braces className="size-3.5" />
        <span className="hidden text-sm md:block">代码</span>
      </Button>
    </TooltipWrapper>
  );
}
