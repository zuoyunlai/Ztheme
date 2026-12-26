"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { AvatarEditor } from "./avatar-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { authClient } from "@/lib/auth-client";

interface ProfileSectionProps {
  initialName: string;
  initialImage: string | null;
  initialEmail: string;
}

export function ProfileSection({ initialName, initialImage, initialEmail }: ProfileSectionProps) {
  const router = useRouter();
  const { data: session, refetch } = authClient.useSession();
  const [pending, setPending] = useState(false);
  // null = 没在编辑，跟随 session；编辑后才用本地值，避免输入被刷新覆盖
  const [draft, setDraft] = useState<string | null>(null);

  const user = session?.user;
  const name = user?.name ?? initialName;
  // user 存在就以它为准：移除头像后 image 是 null，不能回退成旧头像
  const image = user ? (user.image ?? null) : initialImage;
  const email = user?.email ?? initialEmail;

  const value = draft ?? name;
  const trimmed = value.trim();
  const invalid = trimmed.length === 0 || trimmed.length > 50;

  const handleSave = async () => {
    if (invalid || trimmed === name) return;
    setPending(true);
    const { error } = await authClient.updateUser({ name: trimmed });
    setPending(false);

    if (error) {
      toast({
        title: "昵称更新失败",
        description: error.message ?? "请稍后再试",
        variant: "destructive",
      });
      return;
    }

    setDraft(null);
    toast({ title: "昵称已更新" });
    router.refresh();
  };

  return (
    <div className="rounded-lg border-[length:var(--border-width)] p-6">
      <h3 className="text-lg font-semibold">个人资料</h3>
      <p className="text-muted-foreground mt-1 text-sm">头像与昵称会显示在社区主题的作者信息里。</p>

      <div className="mt-5">
        <AvatarEditor
          image={image}
          fallbackName={name}
          onChanged={() => {
            void refetch();
            router.refresh();
          }}
        />
      </div>

      <div className="mt-6 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="profile-name">昵称</Label>
          <div className="flex gap-2">
            <Input
              id="profile-name"
              value={value}
              maxLength={60}
              onChange={(event) => setDraft(event.target.value)}
              className="max-w-xs"
            />
            <Button
              size="sm"
              disabled={pending || invalid || trimmed === name}
              onClick={() => void handleSave()}
            >
              {pending ? <Loader2 className="animate-spin" /> : null}
              保存
            </Button>
          </div>
          {invalid ? (
            <p className="text-destructive text-xs">昵称需为 1–50 个字符</p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label>邮箱</Label>
          <p className="text-muted-foreground text-sm">{email}</p>
        </div>
      </div>
    </div>
  );
}
