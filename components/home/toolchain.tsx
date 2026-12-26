import Link from "next/link";
import { ArrowUpRight, Braces, Paintbrush, Terminal } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CLI_VERSION } from "@/lib/cli-version";

const CHANNELS = [
  {
    icon: Paintbrush,
    title: "可视化编辑器",
    description:
      "调色、排版、品牌 token 与实时预览；导出 CSS 变量、Tailwind 配置或 registry 命令。",
    snippet: null,
    href: "/editor/theme",
    linkLabel: "打开编辑器",
  },
  {
    icon: Terminal,
    title: "命令行",
    description:
      "在本地或 CI 检查设计漂移、扫描页面契约；判定与站点同一套，失败返回非零退出码。",
    snippet: `npx ztheme-cli@${CLI_VERSION} check --file app/globals.css --strict`,
    href: "/cli",
    linkLabel: "查看 CLI 用法",
  },
  {
    icon: Braces,
    title: "HTTP 接口",
    description:
      "主题、规则与场景契约都是纯 HTTP 数据，不需要安装任何客户端，任何 agent 都能直接读。",
    snippet: "GET /r/themes/modern-minimal",
    href: "/llms.txt",
    linkLabel: "打开接口索引",
  },
];

export function Toolchain() {
  return (
    <section id="toolchain" className="w-full py-20 md:py-28">
      <div className="container mx-auto px-4 md:px-6">
        <div className="mx-auto mb-12 max-w-2xl space-y-3 text-center">
          <h2 className="text-3xl font-bold tracking-tight md:text-4xl lg:text-5xl">
            从编辑器到流水线
          </h2>
          <p className="text-muted-foreground text-lg">
            同一个设计系统，三种接入方式；规则只有一份，不随工具分叉。
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {CHANNELS.map((channel) => (
            <Card key={channel.title} className="flex flex-col">
              <CardHeader className="space-y-3">
                <div className="bg-primary/10 text-primary flex size-10 items-center justify-center rounded-xl">
                  <channel.icon className="size-5" />
                </div>
                <CardTitle className="text-lg">{channel.title}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-4">
                <p className="text-muted-foreground text-sm leading-relaxed">
                  {channel.description}
                </p>
                {channel.snippet ? (
                  <pre className="bg-muted/40 mt-auto rounded-lg border-[length:var(--border-width)] p-3 text-xs leading-relaxed whitespace-pre-wrap">
                    <code className="font-mono">{channel.snippet}</code>
                  </pre>
                ) : (
                  <div className="mt-auto" />
                )}
                <Link
                  href={channel.href}
                  className="text-primary inline-flex items-center gap-1 text-sm font-medium hover:underline"
                >
                  {channel.linkLabel}
                  <ArrowUpRight className="size-3.5" />
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}
