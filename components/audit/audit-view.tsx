"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, CheckCircle2, Edit, Moon, Sun, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyBadge } from "@/components/audit/copy-badge";
import { useEditorStore } from "@/store/editor-store";
import type { AuditBadgeState, AuditReport } from "@/utils/theme-audit";
import { AUDIT_STATE_COPY } from "@/utils/audit-status";
import type { ContrastItem } from "@/utils/contrast-check";
import type { ThemeA11yReport } from "@/utils/a11y-baseline";
import type { ThemeStyles } from "@/types/theme";

const OUTCOME_COPY: Record<ContrastItem["outcome"], string> = {
  pass: "通过",
  warn: "边界",
  fail: "不通过",
  unknown: "无法判定",
  skip: "未声明",
};

const OUTCOME_TONE: Record<ContrastItem["outcome"], string> = {
  pass: "text-emerald-700 dark:text-emerald-400",
  warn: "text-amber-700 dark:text-amber-400",
  fail: "text-destructive",
  unknown: "text-amber-700 dark:text-amber-400",
  skip: "text-muted-foreground",
};

const OUTCOME_DOT: Record<ContrastItem["outcome"], string> = {
  pass: "bg-emerald-500",
  warn: "bg-amber-500",
  fail: "bg-destructive",
  unknown: "bg-amber-500",
  skip: "bg-muted-foreground",
};

type MetricTone = "ok" | "bad" | "warn";

const METRIC_DOT: Record<MetricTone, string> = {
  ok: "bg-emerald-500",
  bad: "bg-destructive",
  warn: "bg-amber-500",
};

const METRIC_STATUS: Record<MetricTone, string> = {
  ok: "通过",
  bad: "未通过",
  warn: "参考",
};

function StateIcon({ state }: { state: AuditBadgeState }) {
  if (state === "verified") return <CheckCircle2 aria-hidden="true" className="size-4" />;
  if (state === "unverified") return <AlertTriangle aria-hidden="true" className="size-4" />;
  return <XCircle aria-hidden="true" className="size-4" />;
}

function SectionTitle({ index, title, note }: { index: string; title: string; note?: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b-[length:var(--border-width)] pb-2">
      <span className="text-muted-foreground font-mono text-xs">{index}</span>
      <h2 className="text-base font-semibold tracking-tight">{title}</h2>
      {note && <span className="text-muted-foreground ml-auto text-xs">{note}</span>}
    </div>
  );
}

export function AuditView({
  report,
  styles,
  themeId,
  isPreset,
  isPublic,
  badgeUrl,
  auditUrl,
  a11y = { audited: false, generatedAt: "", nodes: 0 },
}: {
  report: AuditReport;
  styles: ThemeStyles;
  themeId: string;
  isPreset: boolean;
  /** 私有草稿为 false：徽章端点只做公开读取，此时嵌入出去一定是 404 */
  isPublic: boolean;
  badgeUrl: string;
  auditUrl: string;
  /** 真机审计结果（独立来源，不参与 verified）；缺省按「未审计」渲染 */
  a11y?: ThemeA11yReport;
}) {
  const themeState = useEditorStore((state) => state.themeState);
  const setThemeState = useEditorStore((state) => state.setThemeState);
  const previewThemeStyles = useEditorStore((state) => state.previewThemeStyles);
  const clearPreviewStyles = useEditorStore((state) => state.clearPreviewStyles);
  const currentMode = themeState.currentMode;

  // 与主题详情页同一套做法：进入时套用被审计主题的样式，离开时还原，
  // 避免把审计页的主题带进用户正在编辑的草稿。
  // 走预览专用动作：只是查看，不写 history、不清空 redo。
  useEffect(() => {
    previewThemeStyles(styles);
    return () => {
      clearPreviewStyles();
    };
  }, [styles, previewThemeStyles, clearPreviewStyles]);

  const toggleMode = () => {
    setThemeState({
      ...themeState,
      currentMode: currentMode === "light" ? "dark" : "light",
    });
  };

  const state = AUDIT_STATE_COPY[report.badgeState];
  const visibleItems = report.contrast.items.filter((item) => item.outcome !== "skip");
  const skipped = report.contrast.items.length - visibleItems.length;
  const advisory = report.rules.constraints.filter((item) => item.level === "advisory");
  const badgeMarkdown = `[![Ztheme 自检：${state.label}](${badgeUrl})](${auditUrl})`;
  // 预设用查询参数：/editor/theme/<slug> 被 proxy 的登录闸挡着（匿名会被 307 弹回），
  // 而查询参数不在 matcher 里。用户主题本来就要求登录，继续走路径段。
  const editorHref = isPreset
    ? `/editor/theme?preset=${encodeURIComponent(report.slug)}`
    : `/editor/theme/${report.slug}`;
  // 预设的 href 已经自带 ?preset=，追加参数要用 &，否则会拼出两个问号
  const editorLinkFor = (token: string) =>
    `${editorHref}${editorHref.includes("?") ? "&" : "?"}tab=colors&highlight=${encodeURIComponent(token)}`;

  const metrics = [
    {
      label: "对比度",
      value: report.contrast.fails.length,
      unit: "项不通过",
      note: `无法判定 ${report.contrast.unknown.length}`,
      tone: report.contrast.ok ? "ok" : "bad",
    },
    {
      label: "规则断言",
      value: report.rules.results.filter((item) => item.ok).length,
      unit: `/ ${report.rules.results.length} 项`,
      note: report.rules.basis === "curated" ? "人工断言" : "由令牌派生",
      tone: report.rules.ok ? "ok" : "bad",
    },
    {
      label: "CJK 字体",
      value: report.cjk.checks.filter((item) => item.ok).length,
      unit: `/ ${report.cjk.checks.length} 项`,
      note: "中文回退字体",
      tone: report.cjk.ok ? "ok" : "bad",
    },
    {
      label: "APCA 参考",
      value: report.apca.findings.length,
      unit: "组不达标",
      note: "不参与自检结论",
      tone: "warn",
    },
  ] as const;

  return (
    <div className="space-y-10">
      <header className="space-y-6 border-b-[length:var(--border-width)] pb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <p className="text-muted-foreground font-mono text-xs tracking-wide">
              {"审计"} / {report.slug}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold tracking-tight">{report.label}</h1>
              <Badge variant="secondary" className="text-xs">
                契约自检
              </Badge>
              {report.inputs.lifecycle.status === "deprecated" && (
                <Badge variant="outline" className="text-xs">
                  已弃用
                </Badge>
              )}
            </div>
            <p className="text-muted-foreground text-sm">
              {report.origin}
              {" · 判定口径与站点「已验证」徽章一致"}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={toggleMode}
              aria-label={currentMode === "dark" ? "切换到浅色模式" : "切换到深色模式"}
            >
              {currentMode === "dark" ? (
                <Sun aria-hidden="true" className="size-4" />
              ) : (
                <Moon aria-hidden="true" className="size-4" />
              )}
            </Button>
            <Button variant="outline" size="default" asChild>
              <Link href={isPreset ? "/" : `/themes/${themeId}`}>
                <ArrowLeft aria-hidden="true" className="size-4" />
                {isPreset ? "返回首页" : "返回主题页"}
              </Link>
            </Button>
            <Button variant="outline" size="default" asChild>
              <Link href={editorHref}>
                <Edit aria-hidden="true" className="size-4" />
                在编辑器中打开
              </Link>
            </Button>
            <Button variant="outline" size="default" asChild>
              <a href="#embed">复制徽章</a>
            </Button>
          </div>
        </div>

        <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-sm ${state.tone}`}>
          <span className="flex items-center gap-2 font-medium">
            <StateIcon state={report.badgeState} />
            {state.label}
          </span>
          <span className="text-muted-foreground">{state.detail}</span>
        </div>
      </header>

      <section className="bg-border grid gap-px overflow-hidden rounded-lg border-[length:var(--border-width)] sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((metric) => (
          <div key={metric.label} className="bg-background p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground text-xs font-medium tracking-wide">
                {metric.label}
              </span>
              <span aria-hidden="true" className={`size-1.5 rounded-full ${METRIC_DOT[metric.tone]}`} />
              <span className="sr-only">{METRIC_STATUS[metric.tone]}</span>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="font-mono text-2xl tabular-nums tracking-tight">{metric.value}</span>
              <span className="text-muted-foreground text-xs">{metric.unit}</span>
            </div>
            <p className="text-muted-foreground mt-1 text-xs">{metric.note}</p>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <SectionTitle
          index="01"
          title="对比度明细"
          note={`边界 ${report.inputs.boundary} · ${report.inputs.pairCount} 组配对${
            skipped > 0 ? ` · ${skipped} 项未声明已折叠` : ""
          }`}
        />
        <div className="overflow-x-auto rounded-lg border-[length:var(--border-width)]">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-muted-foreground border-b-[length:var(--border-width)] text-left text-xs tracking-wide">
                <th className="px-3 py-2.5 font-medium">范围</th>
                <th className="px-3 py-2.5 font-medium">前景</th>
                <th className="px-3 py-2.5 font-medium">背景</th>
                <th className="px-3 py-2.5 text-right font-medium">比值</th>
                <th className="px-3 py-2.5 text-right font-medium">阈值</th>
                <th className="px-3 py-2.5 font-medium">结论</th>
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((item) => (
                <tr
                  key={`${item.scope}-${item.fg}-${item.bg}`}
                  className="hover:bg-muted/40 border-b-[length:var(--border-width)] transition-colors last:border-0"
                >
                  <td className="px-3 py-2.5 font-mono text-xs">{item.scope}</td>
                  <td className="px-3 py-2.5 font-mono text-xs">{item.fg}</td>
                  <td className="px-3 py-2.5 font-mono text-xs">{item.bg}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {item.ratio === null ? "—" : item.ratio.toFixed(2)}
                  </td>
                  <td className="text-muted-foreground px-3 py-2.5 text-right tabular-nums">
                    {item.min}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-medium ${OUTCOME_TONE[item.outcome]}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`size-1.5 rounded-full ${OUTCOME_DOT[item.outcome]}`}
                      />
                      {OUTCOME_COPY[item.outcome]}
                    </span>
                    {item.reason && item.outcome !== "pass" && (
                      <span className="text-muted-foreground mt-0.5 block text-xs">{item.reason}</span>
                    )}
                    {(item.outcome === "fail" || item.outcome === "warn") &&
                      (item.scope === "light" || item.scope === "dark") && (
                        <span className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                          <Link
                            className="text-primary hover:underline"
                            href={editorLinkFor(item.fg)}
                          >
                            改前景（{item.fg}）
                          </Link>
                          <Link
                            className="text-primary hover:underline"
                            href={editorLinkFor(item.bg)}
                          >
                            改背景（{item.bg}）
                          </Link>
                        </span>
                      )}
                    {item.deviation && (
                      <span
                        className={`mt-0.5 block text-xs font-medium ${
                          item.deviation === "accepted" ? "text-muted-foreground" : "text-destructive"
                        }`}
                      >
                        {item.deviation === "accepted" ? "已记档（见台账理由）" : "台账已过期，按失败计"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-4">
        <SectionTitle
          index="02"
          title="规则断言"
          note={report.rules.basis === "curated" ? "人工断言" : "由令牌派生"}
        />
        <ul className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
            {report.rules.results.map((result) => (
              <li
                key={result.about}
                className={`border-l-[length:var(--border-width-strong)] pl-3 ${result.ok ? "border-emerald-500/40" : "border-destructive"}`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-medium">{result.about}</p>
                  <span
                    className={`shrink-0 text-xs font-medium ${
                      result.ok ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
                    }`}
                  >
                    {result.ok ? "通过" : "未通过"}
                  </span>
                </div>
                <p className="text-muted-foreground mt-0.5 text-xs">{result.detail}</p>
              </li>
            ))}
          </ul>
          {report.rules.basis === "derived" && (
            <p className="text-muted-foreground border-t-[length:var(--border-width)] pt-3 text-xs">
              该主题没有人工断言，规则由令牌派生，只能证明与自身令牌一致，不等于独立质量门。
            </p>
          )}
          {advisory.length > 0 && (
            <div className="space-y-1.5 border-t-[length:var(--border-width)] pt-3">
              <p className="text-xs font-medium">建议（不是硬约束）</p>
              <ul className="text-muted-foreground list-disc space-y-1 pl-4 text-xs">
                {advisory.map((item) => (
                  <li key={item.text}>{item.text}</li>
                ))}
              </ul>
            </div>
          )}
      </section>

      <div className="grid gap-10 lg:grid-cols-2 lg:gap-x-16">
        <section className="space-y-4">
          <SectionTitle index="03" title="CJK 字体回退" />
          <ul className="space-y-3">
            {report.cjk.checks.map((check) => (
              <li
                key={check.name}
                className={`border-l-[length:var(--border-width-strong)] pl-3 ${check.ok ? "border-emerald-500/40" : "border-destructive"}`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-medium">{check.name}</p>
                  <span
                    className={`shrink-0 text-xs font-medium ${
                      check.ok ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"
                    }`}
                  >
                    {check.ok ? "就绪" : "缺失"}
                  </span>
                </div>
                <p className="text-muted-foreground mt-0.5 text-xs">{check.detail}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-3">
          <SectionTitle index="04" title="APCA 补充检查" note="只告警，不参与自检结论" />
        {report.apca.findings.length === 0 ? (
          <p className="text-muted-foreground rounded-lg border-[length:var(--border-width)] border-dashed px-4 py-6 text-sm">
            没有「WCAG 放行但 APCA 不达标」的配对。
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border-[length:var(--border-width)]">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-muted-foreground border-b-[length:var(--border-width)] text-left text-xs tracking-wide">
                  <th className="px-3 py-2.5 font-medium">模式</th>
                  <th className="px-3 py-2.5 font-medium">配对</th>
                  <th className="px-3 py-2.5 text-right font-medium">{"WCAG"}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{"APCA Lc"}</th>
                </tr>
              </thead>
              <tbody>
                {report.apca.findings.map((finding) => (
                  <tr
                    key={`${finding.mode}-${finding.pair}`}
                    className="hover:bg-muted/40 border-b-[length:var(--border-width)] transition-colors last:border-0"
                  >
                    <td className="px-3 py-2.5 font-mono text-xs">{finding.mode}</td>
                    <td className="px-3 py-2.5 font-mono text-xs">{finding.pair}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{finding.wcag.toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{finding.lc.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </section>
      </div>

      <div className="grid gap-10 lg:grid-cols-2 lg:gap-x-16">
        <section className="min-w-0 space-y-3">
          <SectionTitle index="05" title="复现" note="同一份判定可以本地跑出相同数字" />
          <dl className="divide-y-[length:var(--border-width)] rounded-lg border-[length:var(--border-width)] text-sm">
            <div className="grid gap-1 px-4 py-3 sm:grid-cols-[7rem_1fr] sm:items-baseline">
              <dt className="text-muted-foreground text-xs">契约来源</dt>
              <dd className="font-mono text-xs break-all">{"data/preset-checks.json"}</dd>
            </div>
            <div className="grid gap-1 px-4 py-3 sm:grid-cols-[7rem_1fr] sm:items-baseline">
              <dt className="text-muted-foreground text-xs">计算时间</dt>
              <dd className="font-mono text-xs break-all">
                <time dateTime={report.inputs.computedAt}>{report.inputs.computedAt}</time>
              </dd>
            </div>
            <div className="grid gap-1 px-4 py-3 sm:grid-cols-[7rem_1fr] sm:items-baseline">
              <dt className="text-muted-foreground text-xs">规则接口</dt>
              <dd className="font-mono text-xs break-all">
                <a className="underline underline-offset-4" href={`/r/themes/${report.slug}/rules`}>
                  {`/r/themes/${report.slug}/rules`}
                </a>
              </dd>
            </div>
            <div className="grid gap-1 px-4 py-3 sm:grid-cols-[7rem_1fr] sm:items-baseline">
              <dt className="text-muted-foreground text-xs">本地复现</dt>
              <dd className="font-mono text-xs break-all">
                {`ztheme check --file <your.css> --rules ${report.slug}`}
              </dd>
            </div>
          </dl>
        </section>

        <section className="space-y-3">
          <SectionTitle
            index="06"
            title="真机审计"
            note={a11y.audited ? "axe-core · WCAG 2.2 AA" : "还没跑过"}
          />
          {a11y.audited ? (
            <div className="space-y-3 rounded-lg border-[length:var(--border-width)] p-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span
                  className={
                    a11y.nodes === 0
                      ? "text-emerald-700 dark:text-emerald-400 font-medium"
                      : "text-destructive font-medium"
                  }
                >
                  {a11y.nodes === 0 ? "0 个违规节点" : a11y.nodes + " 个违规节点"}
                </span>
                <span className="text-muted-foreground text-xs">
                  亮色 {a11y.light?.nodes ?? "—"} · 暗色 {a11y.dark?.nodes ?? "—"} · 生成于{" "}
                  {a11y.generatedAt.slice(0, 10)}
                </span>
              </div>
              <p className="text-muted-foreground text-xs">
                用无头浏览器把固定组件画廊渲染成这套主题的亮暗两种模式，检查颜色对比度与点击目标尺寸。
                它和上面的静态判定是两条独立来源，**不参与**「已验证」结论。
              </p>
            </div>
          ) : (
            <p className="text-muted-foreground rounded-lg border-[length:var(--border-width)] border-dashed px-4 py-6 text-sm">
              这套主题还没有真机审计结果。跑 npm run a11y:themes 后再跑 npm run a11y:baseline 会写进基线。
            </p>
          )}
        </section>

        <section id="embed" className="min-w-0 scroll-mt-20 space-y-3">
          <SectionTitle index="07" title="嵌入徽章" note="贴进 README，链接回到本页" />
          {isPublic ? (
            <div className="space-y-3 rounded-lg border-[length:var(--border-width)] p-4">
              {/* 徽章是外部 SVG，不走 next/image 的优化管线 */}
              <img src={badgeUrl} alt={`Ztheme 契约自检：${state.label}`} height={20} />
              <CopyBadge value={badgeMarkdown} />
            </div>
          ) : (
            <p className="rounded-lg border-[length:var(--border-width)] border-dashed p-4 text-muted-foreground text-sm">
              当前是私有草稿：徽章只对内置预设与已发布主题开放，此时嵌入会得到 404。发布主题后即可复制徽章。
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
