"use client";

import { FeaturedIcon } from "@/components/examples/application/featured-icon";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { Building2Icon, CircleDollarSignIcon, LandmarkIcon, WalletIcon } from "lucide-react";

const transactions = [
  {
    icon: LandmarkIcon,
    title: "退税",
    description: "2024 Income Tax Refund",
    amount: 542,
    date: "12月20日",
  },
  {
    icon: WalletIcon,
    title: "自由职业收入",
    description: "Payment for Invoice #INV-4421 - Website redesign project",
    amount: 800,
    date: "12月14日",
  },
  {
    icon: Building2Icon,
    title: "工资发放",
    description: "月度工资 - 星海集团，2025 年 11 月薪资",
    amount: 2500,
    date: "12月01日",
  },
];

export function Transactions() {
  return (
    <Card className="w-full">
      <CardHeader className="flex items-center justify-between">
        <CardTitle className="flex items-center gap-1.5">
          <CircleDollarSignIcon className="text-muted-foreground size-4" />
          交易记录
        </CardTitle>
        <CardAction className="self-center">
          <Select defaultValue="last-month">
            <SelectTrigger size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="last-day">最近 24 小时</SelectItem>
              <SelectItem value="last-week">最近 7 天</SelectItem>
              <SelectItem value="last-month">上个月</SelectItem>
              <SelectItem value="last-year">去年</SelectItem>
              <SelectItem value="year-to-date">年初至今</SelectItem>
            </SelectContent>
          </Select>
        </CardAction>
      </CardHeader>

      <Separator />

      <CardContent>
        <Tabs defaultValue="completed">
          <TabsList>
            <TabsTrigger value="completed">已完成</TabsTrigger>
            <TabsTrigger value="pending">处理中</TabsTrigger>
            <TabsTrigger value="cancelled">已取消</TabsTrigger>
          </TabsList>
        </Tabs>
      </CardContent>

      <CardContent className="flex flex-col gap-5">
        {transactions.map((transaction) => (
          <TransactionItem key={transaction.title} {...transaction} />
        ))}
      </CardContent>

      <CardFooter>
        <Button variant="secondary" className="w-full">
          查看全部
        </Button>
      </CardFooter>
    </Card>
  );
}

function TransactionItem({
  icon: Icon,
  title,
  description,
  amount,
  date,
}: (typeof transactions)[number]) {
  const isPositive = amount >= 0;
  const formattedAmount = `${isPositive ? "+" : "-"}$${Math.abs(amount).toFixed(2)}`;

  return (
    <div className="flex gap-2.5">
      <FeaturedIcon>
        <Icon />
      </FeaturedIcon>

      <div className="flex flex-1 flex-col gap-1">
        <h3 className="text-sm font-medium">{title}</h3>
        <p className="text-muted-foreground line-clamp-2 text-xs">{description}</p>
      </div>

      <div className="flex flex-col items-end gap-1">
        <span
          className={cn(
            "text-sm font-medium tabular-nums",
            isPositive ? "text-chart-2" : "text-destructive"
          )}
        >
          {formattedAmount}
        </span>
        <span className="text-muted-foreground text-xs">{date}</span>
      </div>
    </div>
  );
}
