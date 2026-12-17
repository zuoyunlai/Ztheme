"use client";

import { useTheme, useToggleThemeOnClick } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Moon, Sun } from "lucide-react";
import { TooltipWrapper } from "./tooltip-wrapper";

interface ThemeToggleProps extends React.ComponentProps<typeof Button> {}

export function ThemeToggle({ className, ...props }: ThemeToggleProps) {
  const { theme } = useTheme();
  const handleThemeToggle = useToggleThemeOnClick();

  return (
    <TooltipWrapper label="切换主题" asChild>
      <Button
        aria-label="切换主题"
        className={cn("cursor-pointer", className)}
        {...props}
        onClick={handleThemeToggle}
      >
        {theme === "light" ? <Sun /> : <Moon />}
      </Button>
    </TooltipWrapper>
  );
}
