import { NextRequest } from "next/server";
import { generateObject } from "ai";
import { z } from "zod";

import { getViewableTheme } from "@/actions/themes";
import { getMyProvider } from "@/lib/ai/providers";
import { AUDIT_EXPLAIN_SYSTEM, FINDINGS_EXPLAIN_SYSTEM } from "@/lib/ai/prompts";
import { auditExplainSchema, findingsExplainSchema } from "@/lib/ai/assist-schemas";
import { chargeAiRequest, recordAiTokens, startAiRequest, runAiCall } from "@/lib/ai/route-guard";
import { handleError } from "@/lib/error-response";
import {
  RequestBodyInvalidJsonError,
  RequestBodyTooLargeError,
  readJsonWithLimit,
} from "@/lib/read-json-with-limit";
import { ValidationError } from "@/types/errors";
import type { ThemeStyles } from "@/types/theme";
import { buildAuditExplainInput, buildFindingsExplainInput } from "@/utils/ai/audit-explain";
import { assembleAudit } from "@/utils/theme-audit";

/**
 * POST /api/audit/explain
 *
 * 两种输入：
 * - { themeId }：服务端重新计算审计，解释主题问题与修复优先级
 * - { findings }：解释 CLI 静态检查的发现（只收规则与消息，不收源码）
 *
 * 模型只解释、不写值；主题审计的判定仍以 assembleAudit 为准。
 */
export const runtime = "nodejs";

const MAX_BODY_BYTES = 64 * 1024;

const requestSchema = z
  .object({
    themeId: z.string().min(1).max(200).optional(),
    findings: z
      .array(
        z.object({
          rule: z.string().min(1).max(80),
          message: z.string().min(1).max(600),
          file: z.string().max(200).optional(),
          line: z.number().int().positive().optional(),
        })
      )
      .min(1)
      .max(40)
      .optional(),
  })
  .refine((value) => Boolean(value.themeId) !== Boolean(value.findings), {
    message: "themeId 与 findings 必须二选一",
  });

export async function POST(req: NextRequest) {
  try {
    const { userId, subscriptionCheck } = await startAiRequest(req, {
      bucket: "ai-audit-explain",
      feature: "audit-explain",
      limit: 10,
    });

    let body: unknown;
    try {
      body = await readJsonWithLimit(req, MAX_BODY_BYTES);
    } catch (error) {
      if (error instanceof RequestBodyTooLargeError) {
        throw new ValidationError("请求体过大");
      }
      if (error instanceof RequestBodyInvalidJsonError) {
        throw new ValidationError("请求体不是合法 JSON");
      }
      throw error;
    }

    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("解释请求参数无效", parsed.error.format());
    }

    const model = getMyProvider().languageModel("prompt-enhancement");

    // 主题先解析、再扣费：主题不存在或不属于当前用户时不该扣掉一次免费额度
    // （辅助功能只有 1 次，白扣一次等于直接劝退）。
    let themeInput: { label: string; report: ReturnType<typeof assembleAudit>; styles: ThemeStyles } | null =
      null;
    if (parsed.data.themeId) {
      const theme = await getViewableTheme(parsed.data.themeId);
      const styles = theme.styles as ThemeStyles;
      const report = assembleAudit({
        slug: theme.id,
        label: theme.name ?? theme.id,
        origin: "主题审计",
        source: "derived",
        styles,
      });
      themeInput = { label: theme.name, report, styles };
    }

    const usage = await chargeAiRequest(
      userId,
      subscriptionCheck.isSubscribed,
      model.modelId,
      "audit-explain"
    );

    if (themeInput) {
      const result = await runAiCall(userId, usage, () =>
        generateObject({
          model,
          schema: auditExplainSchema,
          system: AUDIT_EXPLAIN_SYSTEM,
          prompt: JSON.stringify(
            buildAuditExplainInput({
              label: themeInput.label,
              report: themeInput.report,
              styles: themeInput.styles,
            })
          ),
          temperature: 0.2,
          maxOutputTokens: 900,
        })
      );

      await recordAiTokens(userId, usage.id, result.usage, "audit-explain-theme");
      return Response.json({ mode: "theme", result: result.object });
    }

    const result = await runAiCall(userId, usage, () =>
      generateObject({
        model,
        schema: findingsExplainSchema,
        system: FINDINGS_EXPLAIN_SYSTEM,
        prompt: JSON.stringify(buildFindingsExplainInput(parsed.data.findings ?? [])),
        temperature: 0.2,
        maxOutputTokens: 1200,
      })
    );

    await recordAiTokens(userId, usage.id, result.usage, "audit-explain-findings");
    return Response.json({ mode: "findings", result: result.object });
  } catch (error) {
    return handleError(error, { route: "/api/audit/explain" });
  }
}
