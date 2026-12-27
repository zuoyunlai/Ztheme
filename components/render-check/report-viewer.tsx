"use client";

import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  RotateCcw,
  Upload,
  XCircle,
} from "lucide-react";
import { useMemo, useRef, useState, type DragEvent } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import sampleReportJson from "./sample-report.json";

/**
 * 渲染验收报告查看器（前端，2026-12-27）。
 *
 * - 默认展示一份真实跑出的 ztheme.render-report/1 快照（CJK 夹具：23 pass / 6 fail / 2 unknown）；
 * - 可拖入或选择本地 .ztheme/render-report.json 查看自己的报告；
 * - **纯浏览器本地解析，不上传任何内容、不调用外部服务**；
 * - 只展示报告里已有的字段（三态、基线差量、覆盖边界），不重新判定、不把 unknown 说成通过。
 */

type FindingStatus = "pass" | "fail" | "unknown";

export type RenderFinding = {
  ruleId: string;
  severity?: string;
  status: string;
  routeId?: string;
  path?: string;
  state?: string;
  viewport?: string;
  colorScheme?: string;
  locator?: {
    selector?: string;
    textSample?: string;
    bbox?: { x: number; y: number; width: number; height: number };
  } | null;
  measured?: Record<string, unknown>;
  threshold?: Record<string, unknown>;
  reason?: string;
  signature?: string;
  evidence?: Record<string, unknown>;
};

export type RenderReport = {
  schema: string;
  runId?: string;
  generatedAt?: string;
  engine?: { name?: string; version?: string; contract?: string; ruleset?: string };
  target?: { baseUrl?: string; profile?: string; colorSchemes?: string[] };
  ok?: boolean | null;
  summary?: Record<string, number>;
  coverage?: {
    glyphs?: string;
    truncated?: boolean;
    pages?: Array<Record<string, unknown>>;
  };
  baseline?: {
    present?: boolean;
    updated?: boolean;
    path?: string;
    newRegressions?: number;
    fixed?: number;
    persisting?: number;
    newUnknown?: number;
    resolved?: number;
    counts?: { pass?: number; fail?: number; unknown?: number };
  };
  findings: RenderFinding[];
  reproduce?: string;
};

const STATUS_LABEL: Record<FindingStatus, string> = {
  pass: "通过",
  fail: "失败",
  unknown: "无法判定",
};

const STATUS_STYLE: Record<FindingStatus, string> = {
  pass: "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  fail: "border-destructive/40 bg-destructive/10 text-destructive",
  unknown: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
};

const FILTERS = [
  { id: "attention", label: "未通过" },
  { id: "fail", label: "失败" },
  { id: "unknown", label: "无法判定" },
  { id: "pass", label: "通过" },
  { id: "all", label: "全部" },
] as const;

type FilterId = (typeof FILTERS)[number]["id"];

const sampleReport = sampleReportJson as unknown as RenderReport;

function isRenderReport(value: unknown): value is RenderReport {
  if (typeof value !== "object" || value === null) return false;
  const record = value as { schema?: unknown; findings?: unknown };
  return record.schema === "ztheme.render-report/1" && Array.isArray(record.findings);
}

function statusOf(finding: RenderFinding): FindingStatus {
  return finding.status === "pass" || finding.status === "fail" || finding.status === "unknown"
    ? finding.status
    : "unknown";
}

function findingDetail(finding: RenderFinding): string {
  if (finding.reason) return finding.reason;
  const contrast = finding.measured?.contrast;
  const min = finding.threshold?.min;
  if (typeof contrast === "number") {
    if (finding.status === "fail" && typeof min === "number") return `对比度 ${contrast} < ${min}`;
    return `对比度 ${contrast}`;
  }
  const overflow = finding.measured;
  if (overflow && (overflow.horizontal === true || overflow.clipped === true)) {
    const parts: string[] = [];
    if (overflow.horizontal === true) parts.push("横向溢出");
    if (overflow.clipped === true) parts.push("被裁切");
    return parts.join(" / ");
  }
  return "";
}

function overallText(ok: boolean | null | undefined): { label: string; className: string } {
  if (ok === true) return { label: "通过", className: STATUS_STYLE.pass };
  if (ok === false) return { label: "失败", className: STATUS_STYLE.fail };
  return { label: "含无法判定", className: STATUS_STYLE.unknown };
}

export function ReportViewer() {
  const [report, setReport] = useState<RenderReport>(sampleReport);
  const [fileName, setFileName] = useState<string>("示例报告（真实夹具快照）");
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterId>("attention");
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const summary = report.summary ?? {};
  const pass = Number(summary.pass ?? 0);
  const fail = Number(summary.fail ?? 0);
  const unknown = Number(summary.unknown ?? 0);
  const total = Number(summary.total ?? report.findings.length);
  const pages = report.coverage?.pages?.length ?? 0;
  const truncatedPages = Number(summary.truncatedPages ?? 0);
  const errorPages = Number(summary.errorPages ?? 0);
  const baseline = report.baseline;
  const overall = overallText(report.ok);

  const counts = useMemo(
    () => ({
      pass: report.findings.filter((f) => statusOf(f) === "pass").length,
      fail: report.findings.filter((f) => statusOf(f) === "fail").length,
      unknown: report.findings.filter((f) => statusOf(f) === "unknown").length,
      all: report.findings.length,
      attention: report.findings.filter((f) => statusOf(f) !== "pass").length,
    }),
    [report]
  );

  const visibleFindings = useMemo(() => {
    const list =
      filter === "all"
        ? report.findings
        : filter === "attention"
          ? report.findings.filter((f) => statusOf(f) !== "pass")
          : report.findings.filter((f) => statusOf(f) === filter);
    return list.slice(0, 80);
  }, [filter, report]);

  async function loadFile(file: File) {
    setError(null);
    if (file.size > 5 * 1024 * 1024) {
      setError("报告文件超过 5 MB，请在本地确认是否是 ztheme.render-report/1 JSON。");
      return;
    }
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      if (!isRenderReport(parsed)) {
        setError("不是 ztheme.render-report/1 报告：需要 schema 字段为 ztheme.render-report/1 且包含 findings 数组。");
        return;
      }
      setReport(parsed);
      setFileName(file.name);
      setFilter("attention");
    } catch {
      setError("文件不是合法 JSON，未加载。示例报告保持不变。");
    }
  }

  function onPickFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) void loadFile(file);
    event.target.value = "";
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void loadFile(file);
  }

  function resetSample() {
    setReport(sampleReport);
    setFileName("示例报告（真实夹具快照）");
    setError(null);
    setFilter("attention");
  }

  return (
    <div className="space-y-6">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={onDrop}
        className={cn(
          "bg-muted/20 flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed p-4 sm:flex-row sm:items-center",
          dragActive ? "border-primary bg-primary/5" : "border-border"
        )}
      >
        <div className="flex items-start gap-3">
          <div className="bg-primary/10 text-primary mt-0.5 rounded-lg p-2">
            <Upload className="size-4" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium">载入你的报告</p>
            <p className="text-muted-foreground text-xs leading-relaxed">
              拖入或选择 <code className="font-mono">.ztheme/render-report.json</code>
              （只接受 <code className="font-mono">ztheme.render-report/1</code>）。解析只在当前浏览器完成，文件不会上传。
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            id="render-report-file"
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={onPickFile}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => inputRef.current?.click()}
            className="cursor-pointer"
          >
            <Upload className="size-4" aria-hidden="true" />
            选择报告
          </Button>
          {fileName !== "示例报告（真实夹具快照）" ? (
            <Button type="button" variant="ghost" onClick={resetSample} className="cursor-pointer">
              <RotateCcw className="size-4" aria-hidden="true" />
              恢复示例
            </Button>
          ) : null}
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="border-destructive/40 bg-destructive/5 text-destructive rounded-lg border px-3 py-2 text-xs"
        >
          {error}
        </p>
      ) : null}

      <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="inline-flex items-center gap-1.5">
          <FileText className="size-3.5" aria-hidden="true" />
          当前查看：<span className="text-foreground font-medium">{fileName}</span>
        </span>
        {report.engine?.version ? <span>运行器 {report.engine.version}</span> : null}
        {report.target?.profile ? <span>配置档：{report.target.profile}</span> : null}
        {report.generatedAt ? <span>生成于 {report.generatedAt.slice(0, 19).replace("T", " ")}（UTC 时间）</span> : null}
      </div>

      <div aria-live="polite" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-muted-foreground text-xs font-medium">总体结论</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 px-4">
            <Badge variant="outline" className={cn("text-sm", overall.className)}>
              {report.ok === true ? (
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
              ) : report.ok === false ? (
                <XCircle className="size-3.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="size-3.5" aria-hidden="true" />
              )}
              {overall.label}
            </Badge>
            <p className="text-muted-foreground text-xs leading-relaxed">
              有失败即失败；无失败但含 unknown 时不算通过。
            </p>
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-muted-foreground text-xs font-medium">三态分布</CardTitle>
          </CardHeader>
          <CardContent className="px-4">
            <div className="flex items-baseline gap-3">
              <span className="text-2xl font-semibold tabular-nums">{pass}</span>
              <span className="text-muted-foreground text-xs">通过</span>
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              失败 <span className="text-foreground font-medium tabular-nums">{fail}</span> · 无法判定{" "}
              <span className="text-foreground font-medium tabular-nums">{unknown}</span> · 共 {total} 条
            </p>
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-muted-foreground text-xs font-medium">相对基线</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 px-4">
            {baseline?.updated ? (
              <p className="text-sm font-medium">
                已更新基线（失败 {baseline.counts?.fail ?? "—"} · 无法判定 {baseline.counts?.unknown ?? "—"}）
              </p>
            ) : baseline?.present ? (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-semibold tabular-nums">{baseline.newRegressions ?? 0}</span>
                  <span className="text-muted-foreground text-xs">新增退化</span>
                </div>
                <p className="text-muted-foreground text-xs">
                  已修复 {baseline.fixed ?? 0} · 持续失败 {baseline.persisting ?? 0} · 新增无法判定{" "}
                  {baseline.newUnknown ?? 0}
                </p>
              </>
            ) : (
              <p className="text-muted-foreground text-sm">未建立基线（只报告当前状态）</p>
            )}
          </CardContent>
        </Card>

        <Card className="gap-2 py-4">
          <CardHeader className="px-4">
            <CardTitle className="text-muted-foreground text-xs font-medium">覆盖面与边界</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 px-4">
            <p className="text-sm font-medium tabular-nums">{pages} 个页面快照</p>
            <p className="text-muted-foreground text-xs leading-relaxed">
              截断页面 {truncatedPages} · 错误页面 {errorPages} · 字形覆盖{" "}
              <span className="text-foreground font-medium">
                {report.coverage?.glyphs === "unchecked" ? "未校验（unchecked）" : String(report.coverage?.glyphs ?? "—")}
              </span>
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((item) => {
          const count = counts[item.id];
          const active = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(item.id)}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                active
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border text-muted-foreground hover:text-foreground hover:bg-accent"
              )}
            >
              {item.label}
              <span className={cn("tabular-nums", active ? "text-primary-foreground/80" : "text-muted-foreground/80")}>{count}</span>
            </button>
          );
        })}
      </div>

      {visibleFindings.length === 0 ? (
        <div className="bg-muted/20 text-muted-foreground rounded-xl border px-4 py-8 text-center text-sm">
          {filter === "attention" ? "这份报告没有 fail / unknown 项，全部通过。" : "该筛选下没有记录。"}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-medium">状态</th>
                <th scope="col" className="px-3 py-2.5 font-medium">规则</th>
                <th scope="col" className="px-3 py-2.5 font-medium">位置</th>
                <th scope="col" className="px-3 py-2.5 font-medium">详情</th>
              </tr>
            </thead>
            <tbody>
              {visibleFindings.map((finding, index) => {
                const status = statusOf(finding);
                const sample = finding.locator?.textSample;
                const where = [finding.path ?? "—", finding.viewport, finding.colorScheme].filter(Boolean).join(" · ");
                return (
                  <tr key={`${finding.signature ?? finding.ruleId}-${index}`} className="border-t align-top">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <Badge variant="outline" className={cn(STATUS_STYLE[status])}>
                        {STATUS_LABEL[status]}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      <code className="font-mono text-xs">{finding.ruleId}</code>
                    </td>
                    <td className="text-muted-foreground max-w-[220px] px-3 py-2.5 text-xs">
                      <div className="text-foreground break-all">{where}</div>
                      {sample ? <div className="mt-1 line-clamp-2 break-all">「{sample}」</div> : null}
                    </td>
                    <td className="text-muted-foreground max-w-[280px] px-3 py-2.5 text-xs break-words">
                      {findingDetail(finding) || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {visibleFindings.length < counts[filter] ? (
        <p className="text-muted-foreground text-xs">
          仅展示前 80 条（当前筛选共 {counts[filter]} 条）；完整内容请看本地报告文件。
        </p>
      ) : null}
    </div>
  );
}
