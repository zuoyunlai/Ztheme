import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  GitBranch,
  Package,
  ShieldCheck,
  Terminal,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CLI_VERSION } from "@/lib/cli-version";
import { PageViewBeacon } from "@/components/page-view-beacon";
import { pageMetadata } from "@/lib/seo";
import { SITE_REPO } from "@/lib/site";
import { cn } from "@/lib/utils";

export const metadata: Metadata = pageMetadata({
  title: "ztheme CLI — 在终端里守住设计系统",
  description:
    "轻量命令行工具：从站点契约拉取主题、检查设计漂移、生成 AGENTS.md，并把对比度与场景规则接进 CI。",
  path: "/cli",
  locale: "zh-CN",
});

const NPM_URL = "https://www.npmjs.com/package/ztheme-cli";
const CLI_REPO_URL = `${SITE_REPO}/tree/main/cli`;

const STEPS = [
  {
    title: "首次接入",
    body: "拉取一套主题，生成 CSS、锁文件与 AGENTS.md；之后每次改动都能对照锁文件检查。",
    command: `npx ztheme-cli@${CLI_VERSION} init modern-minimal --dir .`,
  },
  {
    title: "检查漂移",
    body: "把 globals.css 交给站点同一套判定；不达标与无法判定在 --strict 下都算失败。",
    command: `npx ztheme-cli@${CLI_VERSION} check --file app/globals.css --rules modern-minimal --strict`,
  },
  {
    title: "扫描页面",
    body: "检查组件里的硬编码颜色、缺失的语义 token 与场景契约，输出可进 CI 的 JSON。",
    command: `npx ztheme-cli@${CLI_VERSION} audit --json`,
  },
] as const;

const COMMANDS = [
  { command: "ztheme list", description: "列出站点上的全部主题" },
  { command: "ztheme show <slug>", description: "打印单套主题的 JSON" },
  {
    command: "ztheme add <slug>",
    description: "生成 CSS 文件，或用 --patch 写进 globals.css 的标记块",
  },
  {
    command: "ztheme check --file <css>",
    description: "按站点契约检查对比度与 CJK 回退，--strict 判失败",
  },
  {
    command: "ztheme upgrade --check",
    description: "对照锁文件列出令牌增删改与对比度影响",
  },
  {
    command: "ztheme init <slug>",
    description: "首次接入：CSS、锁文件与 AGENTS.md 一次生成",
  },
  {
    command: "ztheme audit",
    description: "扫描页面源码，检查硬编码颜色与场景 token 契约",
  },
  {
    command: "ztheme render",
    description: "渲染验收（薄转发到独立包 ztheme-render；真实页面采集 + /r/render-check 判定）",
  },
  {
    command: "ztheme passport <slug>",
    description: "从主题锁文件生成 ztheme.passport/1 可复算档案（无签名）",
  },
] as const;

const REASONS = [
  {
    icon: ShieldCheck,
    title: "判定只有一份",
    body: "对比度与 CJK 判定在站点 /r/check 计算，CLI 不复制算法，本地与 CI 得到同一个结论。",
  },
  {
    icon: Package,
    title: "单运行时依赖",
    body: "只依赖 postcss 解析 CSS AST；其余使用 Node 内置的 fetch、fs 与 crypto，npx 即可运行。",
  },
  {
    icon: GitBranch,
    title: "能进 CI",
    body: "JSON 输出加非零退出码，直接接进 GitHub Actions，阻止不合规的配色合入。",
  },
  {
    icon: Terminal,
    title: "面向 AI 编码助手",
    body: "init 生成的 AGENTS.md 把令牌清单、硬约束与验收命令交给助手，减少“看着差不多就提交”。",
  },
] as const;

const CI_SNIPPET = `- uses: actions/checkout@v4
- uses: actions/setup-node@v4
  with:
    node-version: 24
- run: npx --yes ztheme-cli@${CLI_VERSION} check --file app/globals.css --strict
- run: npx --yes ztheme-cli@${CLI_VERSION} audit --json > ztheme-audit.json
  # 默认连线上站点；自托管部署在 env 里加 ZTHEME_BASE 指向你的实例`;

function CodeBlock({ children, wrap = false }: { children: string; wrap?: boolean }) {
  return (
    <pre
      className={cn(
        "bg-muted/40 rounded-lg border-[length:var(--border-width)] p-4 text-xs leading-relaxed",
        wrap ? "whitespace-pre-wrap break-words" : "overflow-x-auto"
      )}
    >
      <code className="font-mono">{children}</code>
    </pre>
  );
}

export default function CliPage() {
  return (
    <div className="from-background via-background to-muted/20 relative isolate min-h-screen bg-gradient-to-br">
      <PageViewBeacon event="CLI_PAGE_VIEWED" properties={{ cliVersion: CLI_VERSION }} />
      <div className="absolute inset-0 -z-10 overflow-hidden">
        <div className="bg-primary/10 absolute top-0 right-0 size-80 translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl" />
        <div className="bg-secondary/10 absolute bottom-0 left-0 size-80 -translate-x-1/2 translate-y-1/2 rounded-full blur-3xl" />
      </div>

      <div className="relative container mx-auto space-y-24 px-4 py-20 md:px-6">
        <section className="mx-auto max-w-3xl space-y-6 text-center">
          <Badge variant="secondary" className="mx-auto">
            轻量 CLI · 与站点同一套判定
          </Badge>
          <h1 className="text-4xl font-bold tracking-tight text-pretty md:text-6xl">
            在终端里守住设计系统
          </h1>
          <p className="text-muted-foreground mx-auto max-w-2xl text-base text-balance md:text-lg">
            从主题库拉取配色，检查令牌漂移，并把对比度、CJK 回退与场景契约接进 CI。
            判定统一在站点计算，本地和流水线得到同一个结论。
          </p>
          <p className="text-muted-foreground mx-auto max-w-2xl text-sm text-balance">
            CLI 的判定由站点计算。0.0.17 起默认连接线上站点 https://www.ztheme.com.cn，
            开箱即用；0.0.18 起新增渲染验收转发（ztheme render）与主题护照（ztheme passport）。
            自托管部署用 ZTHEME_BASE 指向你自己的实例。
          </p>
          <div className="mx-auto max-w-xl">
            <CodeBlock>{`npx ztheme-cli@${CLI_VERSION} --help`}</CodeBlock>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button asChild size="lg">
              <a href={NPM_URL} target="_blank" rel="noopener noreferrer">
                安装 ztheme-cli
                <ArrowRight className="ml-1 size-4" />
              </a>
            </Button>
            <Button asChild size="lg" variant="outline">
              <a href={CLI_REPO_URL} target="_blank" rel="noopener noreferrer">
                查看完整文档
              </a>
            </Button>
          </div>
        </section>

        <section className="mx-auto max-w-5xl space-y-8">
          <div className="space-y-2 text-center">
            <h2 className="text-3xl font-bold tracking-tight">三步上手</h2>
            <p className="text-muted-foreground text-sm">
              第一次接入、日常检查、提交前扫描，各一条命令。三条命令都要连上一个可访问的
              Ztheme 实例：默认连线上 https://www.ztheme.com.cn，自托管用 ZTHEME_BASE 覆盖。
            </p>
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <Card key={step.title} className="flex flex-col">
                <CardHeader className="space-y-2">
                  <span className="text-muted-foreground font-mono text-xs">
                    {`0${index + 1}`}
                  </span>
                  <CardTitle className="text-lg">{step.title}</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-4">
                  <p className="text-muted-foreground text-sm">{step.body}</p>
                  <CodeBlock wrap>{step.command}</CodeBlock>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-4xl space-y-8">
          <div className="space-y-2 text-center">
            <h2 className="text-3xl font-bold tracking-tight">命令一览</h2>
            <p className="text-muted-foreground text-sm">
              详细参数与边界以仓库里的 cli/README.md 为准。
            </p>
          </div>
          <div className="overflow-x-auto rounded-lg border-[length:var(--border-width)]">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">命令</th>
                  <th className="px-4 py-3 font-medium">用途</th>
                </tr>
              </thead>
              <tbody>
                {COMMANDS.map((item) => (
                  <tr key={item.command} className="border-t-[length:var(--border-width)]">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <code className="font-mono text-xs">{item.command}</code>
                    </td>
                    <td className="text-muted-foreground px-4 py-3">{item.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mx-auto max-w-5xl space-y-8">
          <div className="space-y-2 text-center">
            <h2 className="text-3xl font-bold tracking-tight">为什么不是又一份规则</h2>
            <p className="text-muted-foreground text-sm">
              CLI 只负责取数、对比与退出码；规则本身仍然只有站点这一份。
            </p>
          </div>
          <div className="grid gap-6 sm:grid-cols-2">
            {REASONS.map((reason) => (
              <Card key={reason.title}>
                <CardHeader className="flex flex-row items-center gap-3 space-y-0">
                  <div className="bg-primary/10 text-primary flex size-9 items-center justify-center rounded-lg">
                    <reason.icon className="size-4" />
                  </div>
                  <CardTitle className="text-base">{reason.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-muted-foreground text-sm">{reason.body}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-3xl space-y-6">
          <div className="space-y-2 text-center">
            <h2 className="text-3xl font-bold tracking-tight">接进 CI</h2>
            <p className="text-muted-foreground text-sm">
              check 与 audit 都支持非零退出码；audit 的 JSON 可直接存成构建产物。
            </p>
          </div>
          <CodeBlock>{CI_SNIPPET}</CodeBlock>
          <ul className="text-muted-foreground mx-auto max-w-xl space-y-2 text-sm">
            {[
              "锁定 CLI 版本，避免流水线随最新版漂移",
              "先跑 check 再跑 audit，失败时能看出是令牌问题还是页面问题",
              "AGENTS.md 会随 init 生成，不需要额外维护一份规则",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2">
                <Check className="text-primary mt-0.5 size-4 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto max-w-3xl space-y-4 text-center">
          <h2 className="text-2xl font-bold tracking-tight">把它接进你的仓库</h2>
          <p className="text-muted-foreground text-sm">
            也可以直接用 HTTP 读取主题与规则，不安装 CLI 同样可行。
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button asChild>
              <a href={NPM_URL} target="_blank" rel="noopener noreferrer">
                前往 npm
                <ArrowRight className="ml-1 size-4" />
              </a>
            </Button>
            <Button asChild variant="outline">
              <a href={CLI_REPO_URL} target="_blank" rel="noopener noreferrer">
                阅读 README
              </a>
            </Button>
            <Button asChild variant="ghost">
              <Link href="/community">先看看社区主题</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/render-check">了解渲染验收</Link>
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}
