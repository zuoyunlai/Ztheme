"use client";

import { cn } from "@/lib/utils";
import { cloneElement, ComponentProps, isValidElement, ReactElement } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

export function TooltipWrapper({
  label,
  command,
  className,
  children,
  ...props
}: ComponentProps<typeof TooltipTrigger> & {
  label: string;
  command?: React.ReactNode;
}) {
  return (
    <Tooltip key={label}>
      {/* 触发按钮常常只有图标：tooltip 文案同时也是它的可访问名（axe button-name） */}
      <TooltipTrigger className={cn(className)} {...props}>
        {/*
          asChild 时基础组件不会把 aria-label 透到子元素上（实测），
          而这里的按钮通常只有图标——所以直接克隆子元素把可访问名写上去。
        */}
        {props.asChild && isValidElement(children)
          ? cloneElement(children as ReactElement<{ "aria-label"?: string }>, {
              "aria-label": (props as { "aria-label"?: string })["aria-label"] ?? label,
            })
          : children}
      </TooltipTrigger>

      <TooltipContent>
        <span className="flex items-center gap-[1ch]">
          {label}
          {command && (
            <kbd className="bg-muted text-muted-foreground flex items-center gap-[0.5ch] rounded px-1.5 py-0.5 font-mono text-xs [&>svg]:size-3">
              {command}
            </kbd>
          )}
        </span>
      </TooltipContent>
    </Tooltip>
  );
}
