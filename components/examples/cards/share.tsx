"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";

const people = [
  {
    name: "赵梦琪",
    email: "m@example.com",
    avatar: "/avatars/03.png",
  },
  {
    name: "阮静怡",
    email: "b@example.com",
    avatar: "/avatars/04.png",
  },
  {
    name: "苏菲",
    email: "p@example.com",
    avatar: "/avatars/05.png",
  },
  {
    name: "田以恒",
    email: "e@example.com",
    avatar: "/avatars/01.png",
  },
];
export function CardsShare() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>分享这份文档</CardTitle>
        <CardDescription>任何拿到链接的人都可以查看这份文档。</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-2">
          <Label htmlFor="link" className="sr-only">
            链接
          </Label>
          <Input id="link" value="http://example.com/link/to/document" className="h-8" readOnly />
          <Button size="sm" variant="outline" className="shadow-none">
            复制链接
          </Button>
        </div>
        <Separator className="my-4" />
        <div className="flex flex-col gap-4">
          <div className="text-sm font-medium">有访问权限的人</div>
          <div className="grid gap-6">
            {people.map((person) => (
              <div key={person.email} className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <Avatar>
                    <AvatarImage src={person.avatar} alt="图片" />
                    <AvatarFallback>{person.name.charAt(0)}</AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="text-sm leading-none font-medium">{person.name}</p>
                    <p className="text-muted-foreground text-sm">{person.email}</p>
                  </div>
                </div>
                <Select defaultValue="edit">
                  <SelectTrigger className="ml-auto pr-2" aria-label="编辑">
                    <SelectValue placeholder="选择" />
                  </SelectTrigger>
                  <SelectContent align="end">
                    <SelectItem value="edit">可编辑</SelectItem>
                    <SelectItem value="view">可查看</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
