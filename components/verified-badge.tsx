import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { BadgeCheck } from "lucide-react";

/** 三项判定（对比度 / 规则 / CJK）都通过才出现；依据写在 title 里。 */
export function VerifiedBadge({
  title = "已验证：对比度、规则、CJK 三项都通过",
  className,
}: {
  title?: string;
  className?: string;
}) {
  return (
    <Badge
      variant="secondary"
      className={cn("shrink-0 gap-1 rounded-full px-1.5 text-[10px] font-normal", className)}
      title={title}
    >
      <BadgeCheck className="size-3" />
      已验证
    </Badge>
  );
}
