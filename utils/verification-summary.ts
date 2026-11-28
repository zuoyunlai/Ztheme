import type { VerificationReport } from "@/utils/theme-verified";

/**
 * 把验证报告翻成「给人看的三项检查」。判定口径一律取自 VerificationReport，
 * 这里只做归类与措辞，不引入新的阈值或规则。
 *
 * 为什么单独一层：主题详情页、管理页弹窗、未来的 CLI/接口都要展示同一份依据。
 * 只返回 ok 布尔值，用户只会看到「没过」，然后来问我们为什么。
 */
export type VerificationCheckId = "contrast" | "rules" | "cjk";

export type VerificationCheck = {
  id: VerificationCheckId;
  label: string;
  ok: boolean;
  /** 失败原因逐条列出；通过时给一句说明（规则腿要如实标注是派生的） */
  details: string[];
};

export type VerificationSummary = {
  ok: boolean;
  checks: VerificationCheck[];
};

const LABELS: Record<VerificationCheckId, string> = {
  contrast: "对比度",
  rules: "规则",
  cjk: "CJK",
};

export function describeVerification(report: VerificationReport): VerificationSummary {
  const contrastDetails: string[] = [];
  if (report.contrast.fails.length > 0) contrastDetails.push(...report.contrast.fails);
  // unknown 单独前缀：它和「算出来不够」是两回事，不能混成一句
  if (report.contrast.unknown.length > 0) {
    contrastDetails.push(...report.contrast.unknown.map((item) => "无法解析：" + item));
  }
  if (contrastDetails.length === 0) contrastDetails.push("所有前景/背景配对的对比度都达标");

  const rulesDetails: string[] = [];
  if (report.rules.failed.length > 0) rulesDetails.push(...report.rules.failed);
  else if (report.rules.basis === "derived") {
    // 期望值与实测值同源，这条腿只能证明主题与自己的令牌自洽
    rulesDetails.push("规则由令牌派生，只能证明主题与自身令牌一致");
  } else rulesDetails.push("规则断言全部通过");

  const cjkDetails = report.cjk.ok
    ? ["font-sans 与 font-serif 都带同类中文回退"]
    : report.cjk.checks.filter((check) => !check.ok).map((check) => check.detail);

  return {
    ok: report.ok,
    checks: [
      {
        id: "contrast",
        label: LABELS.contrast,
        ok: report.contrast.ok,
        details: contrastDetails,
      },
      {
        id: "rules",
        label: LABELS.rules,
        ok: report.rules.ok,
        details: rulesDetails,
      },
      {
        id: "cjk",
        label: LABELS.cjk,
        ok: report.cjk.ok,
        details: cjkDetails,
      },
    ],
  };
}
