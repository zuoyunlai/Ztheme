"use client";

import { Circle, Star } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import Link from "next/link";

export function GithubCard() {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <CardTitle>Ztheme</CardTitle>
            <CardDescription>
              面向 shadcn/ui 组件的可视化编辑器，内置精美主题。易用、可定制、开源。
            </CardDescription>
          </div>
          <div className="bg-secondary text-secondary-foreground flex min-w-20 shrink-0 items-center space-x-1 rounded-md">
            <Link href="https://github.com/zuoyunlai/Ztheme">
              <Button variant="secondary" className="flex items-center gap-2 px-3 shadow-none">
                <Star />
                星标
              </Button>
            </Link>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-muted-foreground flex space-x-4 text-sm">
          <div className="flex items-center">
            <Circle className="mr-1 h-3 w-3 fill-sky-400 text-sky-400" />
            TypeScript
          </div>
          <div className="flex items-center">
            <Star className="mr-1 h-3 w-3" />
            20k
          </div>
          <div>2023 年 4 月更新</div>
        </div>
      </CardContent>
    </Card>
  );
}
