import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function ThemeNotFound() {
  return (
    <main className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-center">
        <h1 className="text-4xl font-bold mb-4">未找到主题</h1>
        <p className="text-muted-foreground mb-8">
          你要找的主题不存在，或你没有查看权限。
        </p>
        <Button asChild>
          <Link href="/editor/theme">返回编辑器</Link>
        </Button>
      </div>
    </main>
  );
}
