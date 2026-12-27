import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, GitBranch, ShieldCheck, Terminal } from "lucide-react";

import { Footer } from "@/components/footer";
import { HomeHeader } from "@/components/home/home-header";
import { PageViewBeacon } from "@/components/page-view-beacon";
import { ReportViewer } from "@/components/render-check/report-viewer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CLI_VERSION } from "@/lib/cli-version";
import { pageMetadata } from "@/lib/seo";
import { SITE_REPO } from "@/lib/site";
import { cn } from "@/lib/utils";

export const metadata: Metadata = pageMetadata({
  title: "渲染验收 — 在真实页面上验收主题",
  description:
    "ztheme render 在真实浏览器里采集文字、颜色、字体与溢出事实，交给 /r/render-check 判定，生成可复算的 ztheme.render-report/1 报告：三态、基线对比、中文就绪度一次看清。",
  path: "/render-check",
  locale: "zh-CN",
});

const RENDERER_VERSION = "0.1.0";

function CodeBlock({ children }: { children: string }) {
  return (
    <pre className="bg-muted/40 w-full max-w-full min-w-0 overflow-x-auto rounded-lg border-[length:var(--border-width)] p-4 text-xs leading-relaxed">
      <code className="font-mono">{children}</code>
    </pre>
  );
}

const STEPS = [
  {
    title: "安装运行器与浏览器",
    body: "渲染采集在独立包 ztheme-render 里，主 CLI 不背 Playwright 的依赖。",
    code: `npm i -D ztheme-render@${RENDERER_VERSION}\nnpx playwright install chromium`,
  },
  {
    title: "生成配置，指向你的应用",
    body: "运行器不负责启动你的应用；把 baseUrl 与 routes 改成真实路由即可。",
    code: `npx ztheme-render@${RENDERER_VERSION} init --dir . --base-url http://127.0.0.1:3000`,
  },
  {
    title: "跑 CJK 验收与主题回归",
    body: "判定走站点的 /r/render-check；建立基线后，每次 PR 只看新增退化与已修复项。",
    code: `npx ztheme-render@${RENDERER_VERSION} --config .ztheme/render.json --profile cjk\nnpx ztheme-render@${RENDERER_VERSION} --config .ztheme/render.json --profile theme --update-baseline\nnpx ztheme-render@${RENDERER_VERSION} --config .ztheme/render.json --profile theme --strict`,
  },
] as const;

const PRINCIPLES = [
  {
    icon: ShieldCheck,
    title: "三态，unknown 不算通过",
    body: "pass / fail / unknown 分开计数；渐变、图片、半透明等无法合成背景的情况如实标 unknown。--strict 下 unknown 与截断都不算绿。",
  },
  {
    icon: GitBranch,
    title: "基线只看变化，不藏旧账",
    body: "基线只存稳定签名与状态，不存像素金图。持续存在的失败仍是 fail；新增退化、已修复、持续失败、新增未知分开列出，引擎 major.minor 不一致时拒绝对比。",
  },
  {
    icon: CheckCircle2,
    title: "中文就绪有边界",
    body: "v1 判声明回退、字体加载、真实中文文本的合成对比度与裁切；字形覆盖（豆腐块）暂不校验，报告固定写 unchecked，不冒充已通过。",
  },
] as const;

export default function RenderCheckPage() {
  return (
    <div className="bg-background text-foreground flex min-h-[100dvh] flex-col">
      <PageViewBeacon event="RENDER_CHECK_PAGE_VIEWED" />
      <HomeHeader />
      <main className="w-full flex-1">
        <section className="relative isolate overflow-hidden px-4 pt-20 pb-14 md:px-6 md:pt-28 md:pb-20">
          <div className="bg-primary/10 absolute top-0 left-1/2 -z-10 size-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl" />
          <div className="container mx-auto max-w-4xl text-center">
            <Badge variant="outline" className="border-primary/30 bg-primary/5 text-primary gap-1.5">
              <Terminal className="size-3" aria-hidden="true" />
              渲染验收 · alpha
            </Badge>
            <h1 className="mt-6 text-4xl leading-[1.3] font-bold tracking-[0.01em] text-balance sm:text-5xl sm:leading-[1.26] md:text-6xl md:leading-[1.22]">
              别只看令牌绿不绿，
              <br className="hidden sm:block" />
              看
              <span className="text-primary mx-0.5 font-serif italic tracking-wide sm:mx-1">
                真实页面
              </span>
              读不读得清。
            </h1>
            <p className="text-muted-foreground mx-auto mt-6 max-w-2xl text-base leading-relaxed md:text-lg">
              <span className="text-foreground font-medium">ztheme render</span>{" "}
              在真实浏览器里打开你的页面，采集文字、颜色、字体加载与溢出事实，交给站点{" "}
              <code className="font-mono text-sm">/r/render-check</code>{" "}
              判定，产出一份可复算的 <code className="font-mono text-sm">ztheme.render-report/1</code>{" "}
              报告——设计时生成，提交前验收，升级时不跑偏。
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button asChild size="lg" className="h-11 rounded-[var(--radius-cta)] px-6">
                <a href="#viewer">
                  查看报告示例
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-11 rounded-[var(--radius-cta)] px-6">
                <a href="#quickstart">三步接入</a>
              </Button>
              <Button asChild size="lg" variant="ghost" className="h-11 rounded-[var(--radius-cta)] px-6">
                <Link href="/cli">命令行文档</Link>
              </Button>
            </div>
            <div className="text-muted-foreground mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs">
              <span>真实渲染采集，不靠令牌猜</span>
              <span aria-hidden>·</span>
              <span>本地解析，不上传报告</span>
              <span aria-hidden>·</span>
              <span>判定只有一份服务端实现</span>
            </div>
          </div>
        </section>

        <section id="viewer" className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 pb-20 md:px-6">
          <div className="mb-6 flex flex-col justify-between gap-3 md:flex-row md:items-end">
            <div>
              <h2 className="text-2xl font-bold tracking-tight md:text-3xl">报告长什么样</h2>
              <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-relaxed">
                下面是一份真实跑出的中文夹具报告（CJK 档）。你也可以直接把本地{" "}
                <code className="font-mono">.ztheme/render-report.json</code> 拖进来——只在浏览器里解析，不会上传。
              </p>
            </div>
            <Button asChild variant="outline" size="sm" className="w-fit">
              <a href={`${SITE_REPO}/blob/main/docs/specs/ztheme-cjk-render.md`} target="_blank" rel="noopener noreferrer">
                报告契约 ztheme.render-report/1
              </a>
            </Button>
          </div>
          <Card className="gap-0 py-6">
            <CardContent className="px-4 sm:px-6">
              <ReportViewer />
            </CardContent>
          </Card>
        </section>

        <section id="quickstart" className="bg-muted/20 w-full scroll-mt-24 border-y-[length:var(--border-width)] py-20">
          <div className="mx-auto max-w-6xl px-4 md:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-2xl font-bold tracking-tight md:text-3xl">三步接入你的仓库</h2>
              <p className="text-muted-foreground mt-3 text-sm leading-relaxed">
                判定接口已上线；运行器是独立 npm 包（alpha），接入通常不超过半小时。需要登录的页面请使用可访问的预览/测试会话。
              </p>
            </div>
            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {STEPS.map((step, index) => (
                <div key={step.title} className="bg-background flex min-w-0 flex-col gap-3 rounded-xl border-[length:var(--border-width)] p-5">
                  <div className="flex items-center gap-2">
                    <span className="bg-primary/10 text-primary inline-flex size-6 items-center justify-center rounded-full text-xs font-semibold">
                      {index + 1}
                    </span>
                    <h3 className="text-sm font-semibold">{step.title}</h3>
                  </div>
                  <p className="text-muted-foreground min-h-[3rem] text-xs leading-relaxed">{step.body}</p>
                  <CodeBlock>{step.code}</CodeBlock>
                </div>
              ))}
            </div>
            <p className="text-muted-foreground mt-6 text-center text-xs leading-relaxed">
              退出码：0 通过；1 有 fail（或 --strict 下存在 unknown / 截断 / 部分页面错误）；2 配置、浏览器、网络或站点错误。
              判定地址默认取{" "}
              <code className="font-mono">ZTHEME_BASE</code> 或线上{" "}
              <code className="font-mono">https://www.ztheme.com.cn</code>，自托管用{" "}
              <code className="font-mono">--api-base</code> 覆盖。
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-20 md:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-bold tracking-tight md:text-3xl">它坚持的几件事</h2>
            <p className="text-muted-foreground mt-3 text-sm leading-relaxed">
              渲染验收不制造另一个「全绿」的幻觉：判不了的如实说，修好的、变坏的、一直坏的分开算。
            </p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {PRINCIPLES.map((item) => (
              <Card key={item.title} className="gap-3">
                <CardHeader className="gap-2">
                  <div className="bg-primary/10 text-primary w-fit rounded-lg p-2">
                    <item.icon className="size-4" aria-hidden="true" />
                  </div>
                  <CardTitle className="text-base">{item.title}</CardTitle>
                  <CardDescription className="leading-relaxed">{item.body}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-4 pb-24 md:px-6">
          <div className={cn("bg-muted/20 flex flex-col items-center gap-4 rounded-2xl border-[length:var(--border-width)] px-6 py-10 text-center")}>
            <h2 className="text-xl font-bold tracking-tight md:text-2xl">把渲染验收接进你的发布流程</h2>
            <p className="text-muted-foreground max-w-2xl text-sm leading-relaxed">
              接入指南含 GitHub Actions 示例、基线语义、源码审计合并（<code className="font-mono text-xs">sourceAudit</code>）与每周试点反馈清单。
              主 CLI 的新版（<code className="font-mono text-xs">ztheme-cli@{CLI_VERSION}</code>）另带{" "}
              <code className="font-mono text-xs">ztheme passport</code> 主题护照命令。
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button asChild>
                <a href={`${SITE_REPO}/blob/main/docs/deploy/render-ci-alpha.md`} target="_blank" rel="noopener noreferrer">
                  阅读接入指南
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
              </Button>
              <Button asChild variant="outline">
                <a href={`${SITE_REPO}/tree/main/render`} target="_blank" rel="noopener noreferrer">
                  运行器源码与 README
                </a>
              </Button>
              <Button asChild variant="ghost">
                <Link href="/cli">查看 CLI</Link>
              </Button>
            </div>
            <p className="text-muted-foreground text-xs">
              示例里复算的是 token 层与渲染层事实；完整契约与限制见仓库 docs/specs/ztheme-cjk-render.md。
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
