"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export function CardsReportIssue() {
  const id = React.useId();

  return (
    <Card>
      <CardHeader>
        <CardTitle>报告问题</CardTitle>
        <CardDescription>你遇到了哪方面的问题？</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="grid gap-4 @2xl:grid-cols-2">
          <div className="flex flex-col gap-3">
            <Label htmlFor={`area-${id}`}>领域</Label>
            <Select defaultValue="billing">
              <SelectTrigger id={`area-${id}`} aria-label="领域" className="w-full">
                <SelectValue placeholder="选择" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="team">团队</SelectItem>
                <SelectItem value="billing">账单</SelectItem>
                <SelectItem value="account">账户</SelectItem>
                <SelectItem value="deployments">部署</SelectItem>
                <SelectItem value="support">支持</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-3">
            <Label htmlFor={`security-level-${id}`}>安全级别</Label>
            <Select defaultValue="2">
              <SelectTrigger
                id={`security-level-${id}`}
                className="w-full [&_span]:!block [&_span]:truncate"
                aria-label="安全级别"
              >
                <SelectValue placeholder="选择级别" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">严重级别 1（最高）</SelectItem>
                <SelectItem value="2">严重级别 2</SelectItem>
                <SelectItem value="3">严重级别 3</SelectItem>
                <SelectItem value="4">严重级别 4（最低）</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <Label htmlFor={`subject-${id}`}>主题</Label>
          <Input id={`subject-${id}`} placeholder="我需要帮忙处理…" />
        </div>
        <div className="flex flex-col gap-3">
          <Label htmlFor={`description-${id}`}>描述</Label>
          <Textarea
            id={`description-${id}`}
            placeholder="请提供与问题相关的全部信息。"
            className="min-h-28"
          />
        </div>
      </CardContent>
      <CardFooter className="justify-end gap-2">
        <Button variant="ghost" size="sm">
          取消
        </Button>
        <Button size="sm">提交</Button>
      </CardFooter>
    </Card>
  );
}
