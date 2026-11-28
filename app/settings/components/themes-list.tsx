"use client";

import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useIsMobile } from "@/hooks/use-mobile";
import { useImeSafeInput } from "@/hooks/use-ime-safe-input";
import type { Theme } from "@/types/theme";
import type { VerificationSummary } from "@/utils/verification-summary";
import { ArrowUpDown, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { ThemeCard } from "./theme-card";

interface ThemeWithPublished extends Theme {
  isPublished: boolean;
  /** 服务端按当前 styles 现算的三项判定；卡片据此显示徽章 */
  verification: VerificationSummary;
}

interface ThemesListProps {
  themes: ThemeWithPublished[];
}

export function ThemesList({ themes }: ThemesListProps) {
  const [filteredThemes, setFilteredThemes] =
    useState<ThemeWithPublished[]>(themes);
  const {
    value: searchTerm,
    inputValue: searchInputValue,
    handleChange: handleSearchChange,
    handleCompositionStart,
    handleCompositionEnd,
  } = useImeSafeInput();
  const [sortOption, setSortOption] = useState("newest");
  const isMobile = useIsMobile();

  useEffect(() => {
    const filtered = themes.filter((theme) =>
      theme.name?.toLowerCase().includes(searchTerm.toLowerCase())
    );

    // Sort based on selected option
    const sorted = [...filtered].sort((a, b) => {
      switch (sortOption) {
        case "newest":
          return (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0);
        case "oldest":
          return (a.createdAt?.getTime() || 0) - (b.createdAt?.getTime() || 0);
        case "name":
          return (a.name || "").localeCompare(b.name || "");
        default:
          return 0;
      }
    });

    setFilteredThemes(sorted);
  }, [themes, searchTerm, sortOption]);

  return (
    <section className="space-y-4">
      <div className="ml-auto flex w-fit flex-row gap-2">
        <div className="relative w-fit">
          <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
          <Input
            placeholder="搜索主题…"
            className="w-full pl-8"
            value={searchInputValue}
            onChange={handleSearchChange}
            onCompositionStart={handleCompositionStart}
            onCompositionEnd={handleCompositionEnd}
          />
        </div>
        <Select value={sortOption} onValueChange={setSortOption}>
          <SelectTrigger className="w-[80px] gap-2 md:w-[180px]">
            <ArrowUpDown className="text-muted-foreground h-4 w-4" />
            {!isMobile && <SelectValue placeholder="排序方式" />}
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">最新优先</SelectItem>
            <SelectItem value="oldest">最早优先</SelectItem>
            <SelectItem value="name">名称（A-Z）</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card className="space-y-4 p-4">
        {filteredThemes.length === 0 && searchTerm ? (
          <div className="py-12 text-center">
            <Search className="text-muted-foreground mx-auto mb-4 size-12" />
            <h3 className="mb-1 text-lg font-medium">未找到主题</h3>
            <p className="text-muted-foreground text-pretty">
              No themes match your search term &quot;{searchTerm}&quot;.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredThemes.map((theme) => (
              <ThemeCard
                key={theme.id}
                theme={theme}
                isPublished={theme.isPublished}
                verification={theme.verification}
              />
            ))}
          </div>
        )}
      </Card>
    </section>
  );
}
