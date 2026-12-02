import type { ThemeStyles } from "@/types/theme";
import type { AuditReport } from "@/utils/theme-audit";

/** 审计解释的输入：只带判定相关字段，避免把整份 styles 塞进提示词。 */

const MAX_ITEMS = 20;
const MAX_CHARS = 160;

const clip = (value: string, max = MAX_CHARS) =>
  value.length > max ? value.slice(0, max) + "…" : value;

const TOKEN_KEYS = [
  "background",
  "foreground",
  "card",
  "popover",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "destructive",
  "destructive-foreground",
  "border",
  "input",
  "ring",
  "radius",
  "font-sans",
  "font-serif",
] as const;

export function buildAuditExplainInput(input: {
  label: string;
  report: AuditReport;
  styles: ThemeStyles;
}) {
  const { report, styles } = input;
  const light = styles.light as Record<string, unknown>;
  const dark = styles.dark as Record<string, unknown>;

  const tokens: Record<string, { light: string; dark: string }> = {};
  for (const key of TOKEN_KEYS) {
    const lightValue = light[key];
    const darkValue = dark[key];
    if (typeof lightValue !== "string" && typeof darkValue !== "string") continue;
    tokens[key] = {
      light: clip(typeof lightValue === "string" ? lightValue : ""),
      dark: clip(typeof darkValue === "string" ? darkValue : ""),
    };
  }

  return {
    label: input.label,
    badgeState: report.badgeState,
    contrast: {
      fails: report.contrast.fails.slice(0, MAX_ITEMS).map((item) => clip(item)),
      warns: report.contrast.warns.slice(0, MAX_ITEMS).map((item) => clip(item)),
      unknown: report.contrast.unknown.slice(0, MAX_ITEMS).map((item) => clip(item)),
    },
    rules: {
      basis: report.rules.basis,
      failed: report.rules.results
        .filter((item) => !item.ok)
        .slice(0, MAX_ITEMS)
        .map((item) => ({ about: clip(item.about), detail: clip(item.detail) })),
    },
    cjk: {
      ok: report.cjk.ok,
      failed: report.cjk.checks
        .filter((check) => !check.ok)
        .slice(0, MAX_ITEMS)
        .map((check) => ({ name: clip(check.name), detail: clip(check.detail) })),
    },
    tokens,
  };
}

/** 场景检查发现压缩到模型输入；只发规则与消息，不发源码内容。 */
export function buildFindingsExplainInput(
  findings: Array<{ rule: string; message: string; file?: string; line?: number }>
) {
  return {
    findings: findings.slice(0, 40).map((finding) => ({
      rule: clip(finding.rule, 80),
      message: clip(finding.message, 300),
      file: finding.file ? clip(finding.file, 160) : undefined,
      line: finding.line,
    })),
  };
}
