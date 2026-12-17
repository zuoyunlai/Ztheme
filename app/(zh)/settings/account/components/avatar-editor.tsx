"use client";

import { useRef, useState } from "react";
import { Loader2, Trash2, Upload } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { AVATAR_SOURCE_ACCEPT, fileToAvatarBlob } from "@/utils/avatar-image";

interface AvatarEditorProps {
  image: string | null;
  fallbackName: string;
  onChanged: () => void;
}

export function AvatarEditor({ image, fallbackName, onChanged }: AvatarEditorProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setPending(true);
    try {
      const blob = await fileToAvatarBlob(file);
      const form = new FormData();
      form.append("avatar", blob, "avatar");

      const response = await fetch("/api/account/avatar", { method: "POST", body: form });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message ?? "上传失败，请稍后再试");

      toast({ title: "头像已更新" });
      onChanged();
    } catch (error) {
      toast({
        title: "头像上传失败",
        description: (error as Error).message,
        variant: "destructive",
      });
    } finally {
      setPending(false);
      // 清空才能重复选同一张图
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleRemove = async () => {
    setPending(true);
    try {
      const response = await fetch("/api/account/avatar", { method: "DELETE" });
      if (!response.ok) throw new Error("移除失败，请稍后再试");
      toast({ title: "头像已移除" });
      onChanged();
    } catch (error) {
      toast({
        title: "移除头像失败",
        description: (error as Error).message,
        variant: "destructive",
      });
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex items-center gap-4">
      <Avatar className="size-16">
        {image ? <AvatarImage src={image} alt={fallbackName} /> : null}
        <AvatarFallback className="text-lg">
          {fallbackName?.[0]?.toUpperCase() || "U"}
        </AvatarFallback>
      </Avatar>

      <div className="space-y-2">
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => inputRef.current?.click()}
          >
            {pending ? <Loader2 className="animate-spin" /> : <Upload />}
            {image ? "更换头像" : "上传头像"}
          </Button>
          {image ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={handleRemove}
            >
              <Trash2 />
              移除
            </Button>
          ) : null}
        </div>
        <p className="text-muted-foreground text-xs">
          支持 JPEG / PNG / WebP，自动居中裁成 256×256。
        </p>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={AVATAR_SOURCE_ACCEPT}
        className="hidden"
        onChange={(event) => void handleFile(event.target.files?.[0])}
      />
    </div>
  );
}
