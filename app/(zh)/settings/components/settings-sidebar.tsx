"use client";

import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import {
  ChartNoAxesCombined,
  Coins,
  Palette,
  UserCog,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type NavItem =
  | {
      type: "link";
      href: string;
      label: string;
      icon?: LucideIcon;
    }
  | {
      type: "separator";
      id: string;
    };

const NAV_ITEMS: NavItem[] = [
  { type: "link", href: "/settings/themes", label: "主题", icon: Palette },
  { type: "link", href: "/settings/usage", label: "AI 用量", icon: ChartNoAxesCombined },
  { type: "link", href: "/settings/portal", label: "积分与用量", icon: Coins },
  { type: "separator", id: "account-separator" },
  { type: "link", href: "/settings/account", label: "账号", icon: UserCog },
];

export function SettingsSidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-64 shrink-0">
      <nav className="space-y-1">
        {NAV_ITEMS.map((item) => {
          if (item.type === "separator") {
            return <Separator key={item.id} className="my-2" />;
          }

          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "hover:bg-muted flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                isActive && "bg-muted"
              )}
            >
              {item.icon && <item.icon className="size-4" />}
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
