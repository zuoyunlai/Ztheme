import { z } from "zod";

/** AI 辅助任务的结构化输出；路由返回前还会再做一次业务校验。 */

export const auditExplainSchema = z.object({
  summary: z.string().max(800),
  priorities: z
    .array(
      z.object({
        token: z.string().max(80),
        action: z.string().max(240),
        reason: z.string().max(240),
      })
    )
    .max(5),
  limitations: z.string().max(400).optional(),
});

export const findingsExplainSchema = z.object({
  summary: z.string().max(800),
  items: z
    .array(
      z.object({
        rule: z.string().max(80),
        explanation: z.string().max(400),
        suggestion: z.string().max(400),
        confidence: z.enum(["high", "medium", "low"]),
      })
    )
    .max(40),
});

export const extractedThemeSchema = z.object({
  light: z.record(z.string(), z.string()),
  dark: z.record(z.string(), z.string()),
  note: z.string().max(400).optional(),
});

export const suggestTagsSchema = z.object({
  tags: z.array(z.string()).max(3),
  summary: z.string().max(160),
});

export const deriveBrandSchema = z.object({
  light: z.record(z.string(), z.string()),
  dark: z.record(z.string(), z.string()),
  note: z.string().max(300).optional(),
});

export type AuditExplain = z.infer<typeof auditExplainSchema>;
export type FindingsExplain = z.infer<typeof findingsExplainSchema>;
export type ExtractedTheme = z.infer<typeof extractedThemeSchema>;
export type SuggestTags = z.infer<typeof suggestTagsSchema>;
export type DeriveBrand = z.infer<typeof deriveBrandSchema>;
