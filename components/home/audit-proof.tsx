import Link from "next/link";
import { ArrowRight, BadgeCheck, CheckCircle2, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SITE_URL } from "@/lib/site";
import { cn } from "@/lib/utils";
import { assembleAudit, type AuditBadgeState } from "@/utils/theme-audit";
import { defaultPresets } from "@/utils/theme-presets";

const SLUG = "modern-minimal";

const STATE_LABEL: Record<AuditBadgeState, string> = {
  verified: "三项通过",
  unverified: "存在无法判定",
  failing: "存在未通过",
};

const STATE_DOT: Record<AuditBadgeState, string> = {
  verified: "bg-emerald-500",
  unverified: "bg-amber-500",
  failing: "bg-red-500",
};

export function AuditProof() {
  const preset = defaultPresets[SLUG];
  if (!preset) return null;
  const report = assembleAudit({
    slug: SLUG,
    label: preset.label ?? SLUG,
    origin: "内置预设",
    source: "curated",
    styles: preset.styles,
  });

  const rows = [
    {
      label: "对比度",
      detail: `${report.contrast.items.length} 组配对`,
      ok: report.contrast.ok,
    },
    {
      label: "规则断言",
      detail: `${report.rules.results.length} 条（${report.rules.basis === "curated" ? "人工" : "派生"}）`,
      ok: report.rules.ok,
    },
    {
      label: "CJK 字体回退",
      detail: `${report.cjk.checks.length} 个字体令牌`,
      ok: report.cjk.ok,
    },
  ];

  return (
    <section id="audit" className="w-full py-20 md:py-28">
      <div className="container mx-auto px-4 md:px-6">
        <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.05fr] lg:gap-16">
          <div className="max-w-xl space-y-6">
            <Badge variant="secondary" className="rounded-md">
              可验证
            </Badge>
            <h2 className="text-3xl font-bold tracking-tight md:text-4xl lg:text-5xl">
              设计系统不该只靠
              <span className="text-primary font-serif italic"> 眼睛验收</span>
            </h2>
            <p className="text-muted-foreground text-lg leading-relaxed">
              命令行与 CI 用的是同一份判定：对比度、规则断言与 CJK 字体回退。
              编辑器面板是按当前模式的快速自查，不参与徽章判定。
              公开主题可以打开完整的审计报告，也可以把三态徽章嵌进 README。
            </p>
            <ul className="space-y-3 text-sm">
              {[
                "判定只在站点计算，CLI 不复制算法，本地与流水线结论一致",
                "verified / unverified / failing 三态，无法判定不会被算成通过",
                "公开主题的审计报告与徽章都可匿名访问，草稿一律 404",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="text-primary mt-0.5 size-4 shrink-0" />
                  <span className="text-muted-foreground">{item}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-3">
              <Button asChild>
                <Link href={`/themes/${SLUG}/audit`}>
                  看一个真实报告
                  <ArrowRight className="ml-1 size-4" />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/cli">了解 CLI</Link>
              </Button>
            </div>
          </div>

          <Card className="bg-card/60 shadow-sm">
            <CardHeader className="flex flex-row items-start justify-between gap-4 border-b-[length:var(--border-width)] pb-6">
              <div className="space-y-1">
                <CardTitle className="text-lg">{preset.label ?? SLUG}</CardTitle>
                <p className="text-muted-foreground text-xs">
                  内置预设 · 审计结果实时计算
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-2 rounded-lg border-[length:var(--border-width)] px-3 py-1 text-xs font-medium">
                <span className={cn("size-2 rounded-full", STATE_DOT[report.badgeState])} />
                {STATE_LABEL[report.badgeState]}
              </span>
            </CardHeader>
            <CardContent className="space-y-4 pt-6">
              <ul className="space-y-3">
                {rows.map((row) => (
                  <li key={row.label} className="flex items-center justify-between gap-4 text-sm">
                    <span className="flex items-center gap-2">
                      {row.ok ? (
                        <CheckCircle2 className="size-4 text-emerald-600" />
                      ) : (
                        <XCircle className="text-destructive size-4" />
                      )}
                      {row.label}
                    </span>
                    <span className="text-muted-foreground font-mono text-xs">{row.detail}</span>
                  </li>
                ))}
              </ul>

              <div className="bg-muted/40 overflow-x-auto rounded-lg border-[length:var(--border-width)] p-3">
                <code className="font-mono text-xs">
                  {`![Ztheme audit](${SITE_URL}/r/themes/${SLUG}/badge)`}
                </code>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t-[length:var(--border-width)] pt-4 text-sm">
                <Link
                  href={`/themes/${SLUG}/audit`}
                  className="text-primary hover:underline"
                >
                  完整审计报告
                </Link>
                <a
                  href={`/r/themes/${SLUG}/badge`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
                >
                  <BadgeCheck className="size-4" />
                  徽章接口
                </a>
              </div>

              <p className="text-muted-foreground text-xs">
                静态自检只证明正确写法出现过，不证明渲染结果。
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
