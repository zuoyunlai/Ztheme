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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const plans = [
  {
    id: "starter",
    name: "入门版",
    description: "适合小型团队。",
    price: "¥10",
  },
  {
    id: "pro",
    name: "专业版",
    description: "进阶功能与更大存储。",
    price: "¥20",
  },
] as const;

export function CardsPaymentMethod() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>支付方式</CardTitle>
        <CardDescription>为你的账号添加新的支付方式。</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="flex flex-col gap-3">
          <Label htmlFor="name">姓名</Label>
          <Input id="name" placeholder="示例姓名" />
        </div>
        <fieldset className="flex flex-col gap-3">
          <legend className="text-sm font-medium">套餐</legend>
          <p className="text-muted-foreground text-sm">
            选择最适合你的套餐。
          </p>
          <RadioGroup defaultValue="starter" className="grid gap-3">
            {plans.map((plan) => (
              <Label
                className="has-[[data-state=checked]]:border-ring has-[[data-state=checked]]:bg-primary/5 flex items-start gap-3 rounded-lg border-[length:var(--border-width)] p-3"
                key={plan.id}
              >
                <RadioGroupItem
                  value={plan.id}
                  id={plan.name}
                  className="data-[state=checked]:border-primary"
                />
                <div className="grid gap-1 font-normal">
                  <div className="font-medium">{plan.name}</div>
                  <div className="text-muted-foreground pr-2 text-xs leading-snug text-balance">
                    {plan.description}
                  </div>
                </div>
              </Label>
            ))}
          </RadioGroup>
        </fieldset>
        <div className="flex flex-col gap-3">
          <Label htmlFor="number">卡号</Label>
          <Input id="number" placeholder="" />
        </div>
        <div className="grid grid-cols-3 gap-4">
          <div className="flex flex-col gap-3">
            <Label htmlFor="month">有效期</Label>
            <Select>
              <SelectTrigger id="month" aria-label="月" className="w-full">
                <SelectValue placeholder="月" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">1 月</SelectItem>
                <SelectItem value="2">2 月</SelectItem>
                <SelectItem value="3">3 月</SelectItem>
                <SelectItem value="4">4 月</SelectItem>
                <SelectItem value="5">5 月</SelectItem>
                <SelectItem value="6">6 月</SelectItem>
                <SelectItem value="7">7 月</SelectItem>
                <SelectItem value="8">8 月</SelectItem>
                <SelectItem value="9">9 月</SelectItem>
                <SelectItem value="10">10 月</SelectItem>
                <SelectItem value="11">11 月</SelectItem>
                <SelectItem value="12">12 月</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-3">
            <Label htmlFor="year">年</Label>
            <Select>
              <SelectTrigger id="year" aria-label="年" className="w-full">
                <SelectValue placeholder="年" />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 10 }, (_, i) => (
                  <SelectItem key={i} value={`${new Date().getFullYear() + i}`}>
                    {new Date().getFullYear() + i}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-3">
            <Label htmlFor="cvc">安全码</Label>
            <Input id="cvc" placeholder="安全码" />
          </div>
        </div>
      </CardContent>
      <CardFooter>
        <Button className="w-full">继续</Button>
      </CardFooter>
    </Card>
  );
}
