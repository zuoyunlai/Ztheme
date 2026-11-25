"use client";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export function CardsCookieSettings() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Cookie 设置</CardTitle>
        <CardDescription>在这里管理你的 Cookie 设置。</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="necessary" className="flex flex-col items-start">
            <span>必要 Cookie</span>
            <span className="text-muted-foreground leading-snug font-normal">
              这些 Cookie 是使用网站及其功能所必需的。
            </span>
          </Label>
          <Switch id="necessary" defaultChecked aria-label="必要" />
        </div>
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="functional" className="flex flex-col items-start">
            <span>功能 Cookie</span>
            <span className="text-muted-foreground leading-snug font-normal">
              这些 Cookie 让网站可以提供个性化功能。
            </span>
          </Label>
          <Switch id="functional" aria-label="功能" />
        </div>
      </CardContent>
      <CardFooter>
        <Button variant="outline" className="w-full">
          保存偏好
        </Button>
      </CardFooter>
    </Card>
  );
}
