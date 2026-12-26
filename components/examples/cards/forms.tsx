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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";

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
    description: "更多功能与存储。",
    price: "¥20",
  },
] as const;

export function CardsForms() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">升级你的订阅</CardTitle>
        <CardDescription className="text-balance">
          你当前是免费版。升级到专业版即可使用全部功能。
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3 @3xl:flex-row">
            <div className="flex flex-1 flex-col gap-2">
              <Label htmlFor="name">姓名</Label>
              <Input id="name" placeholder="示例姓名" />
            </div>
            <div className="flex flex-1 flex-col gap-2">
              <Label htmlFor="email">邮箱</Label>
              <Input id="email" placeholder="example@acme.com" />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="card-number">卡号</Label>
            <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-[1fr_80px_60px]">
              <Input
                id="card-number"
                placeholder="1234 1234 1234 1234"
                className="col-span-2 @3xl:col-span-1"
              />
              <Input id="card-number-expiry" placeholder="MM/YY" />
              <Input id="card-number-cvc" placeholder="安全码" />
            </div>
          </div>
          <fieldset className="flex flex-col gap-3">
            <legend className="text-sm font-medium">套餐</legend>
            <p className="text-muted-foreground text-sm">
              选择最适合你的套餐。
            </p>
            <RadioGroup defaultValue="starter" className="grid gap-3 @3xl:grid-cols-2">
              {plans.map((plan) => (
                <Label
                  className="has-[[data-state=checked]]:border-ring has-[[data-state=checked]]:bg-input/20 flex items-start gap-3 rounded-lg border-[length:var(--border-width)] p-3"
                  key={plan.id}
                >
                  <RadioGroupItem
                    value={plan.id}
                    id={plan.name}
                    className="data-[state=checked]:border-primary"
                  />
                  <div className="grid gap-1 font-normal">
                    <div className="font-medium">{plan.name}</div>
                    <div className="text-muted-foreground text-xs leading-snug text-balance">
                      {plan.description}
                    </div>
                  </div>
                </Label>
              ))}
            </RadioGroup>
          </fieldset>
          <div className="flex flex-col gap-2">
            <Label htmlFor="notes">备注</Label>
            <Textarea id="notes" placeholder="输入备注" />
          </div>
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Checkbox id="terms" />
              <Label htmlFor="terms" className="font-normal">
                我同意条款与条件
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="newsletter" defaultChecked />
              <Label htmlFor="newsletter" className="font-normal">
                允许我们向你发送邮件
              </Label>
            </div>
          </div>
        </div>
      </CardContent>
      <CardFooter className="flex justify-between">
        <Button variant="outline" size="sm">
          取消
        </Button>
        <Button size="sm">升级套餐</Button>
      </CardFooter>
    </Card>
  );
}
