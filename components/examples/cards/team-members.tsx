"use client";

import { ChevronDown } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const teamMembers = [
  {
    name: "苏菲",
    email: "m@example.com",
    avatar: "/avatars/01.png",
    role: "所有者",
  },
  {
    name: "李俊豪",
    email: "p@example.com",
    avatar: "/avatars/02.png",
    role: "开发者",
  },
  {
    name: "阮静怡",
    email: "i@example.com",
    avatar: "/avatars/03.png",
    role: "账单",
  },
];

const roles = [
  {
    name: "查看者",
    description: "可查看并评论。",
  },
  {
    name: "开发者",
    description: "可查看、评论和编辑。",
  },
  {
    name: "账单",
    description: "可查看、评论并管理账单。",
  },
  {
    name: "所有者",
    description: "对所有资源的管理员级权限。",
  },
];

export function CardsTeamMembers() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>团队成员</CardTitle>
        <CardDescription>邀请团队成员协作。</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        {teamMembers.map((member) => (
          <div key={member.name} className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <Avatar className="border-[length:var(--border-width)]">
                <AvatarImage src={member.avatar} alt="图片" />
                <AvatarFallback>{member.name.charAt(0)}</AvatarFallback>
              </Avatar>
              <div className="flex flex-col gap-0.5">
                <p className="text-sm leading-none font-medium">{member.name}</p>
                <p className="text-muted-foreground text-xs">{member.email}</p>
              </div>
            </div>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="ml-auto shadow-none">
                  {member.role} <ChevronDown />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="p-0" align="end">
                <Command>
                  <CommandInput placeholder="选择角色…" />
                  <CommandList>
                    <CommandEmpty>未找到角色。</CommandEmpty>
                    <CommandGroup>
                      {roles.map((role) => (
                        <CommandItem key={role.name}>
                          <div className="flex flex-col">
                            <p className="text-sm font-medium">{role.name}</p>
                            <p className="text-muted-foreground">{role.description}</p>
                          </div>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
