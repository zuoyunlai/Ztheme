import type { Metadata } from "next";

import { ExtractForm } from "@/components/extract/extract-form";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "从网页提取主题",
  description: "输入一个公开网页，提取它的 CSS 变量与配色，映射成 shadcn/ui 主题后在编辑器里继续调整。",
  path: "/extract",
  locale: "zh-CN",
});

export default function ExtractPage() {
  return (
    <div className="container mx-auto max-w-3xl px-4 py-16 md:px-6 md:py-24">
      <div className="space-y-3 text-center">
        <h1 className="text-3xl font-bold tracking-tight md:text-5xl">
          从网页提取主题
        </h1>
        <p className="text-muted-foreground mx-auto max-w-2xl text-base text-balance">
          输入一个公开网页，我们会抓取它的 CSS 变量与配色，映射成 shadcn/ui 主题。
          结果只在编辑器中打开，不写入数据库；最终以对比度、规则与 CJK 校验为准。
        </p>
      </div>

      <div className="mt-10">
        <ExtractForm />
      </div>

      <p className="text-muted-foreground mt-8 text-center text-xs">
        只抓取公开可读的 http/https 页面；内网与本机地址会被拒绝。请确认目标站点的使用条款允许读取。
      </p>
    </div>
  );
}
