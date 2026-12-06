/**
 * 邮件发送适配层。
 *
 * 不引入 nodemailer / Resend SDK：自托管部署可能用任何邮件服务，
 * 统一约定一个 webhook（POST JSON），由部署方接到自己的 SMTP/API。
 * 未配置时 `isEmailConfigured()` 为 false，生产注册策略会因此关闭。
 */
export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

const TIMEOUT_MS = 10_000;

export function isEmailConfigured(): boolean {
  return Boolean(process.env.AUTH_EMAIL_WEBHOOK_URL?.trim());
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  const url = process.env.AUTH_EMAIL_WEBHOOK_URL?.trim();
  if (!url) {
    throw new Error("AUTH_EMAIL_WEBHOOK_URL 未配置，无法发送邮件");
  }

  const token = process.env.AUTH_EMAIL_WEBHOOK_TOKEN?.trim();
  const from = process.env.AUTH_EMAIL_FROM?.trim() || "Ztheme <no-reply@localhost>";

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify({ from, ...message }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error("邮件 webhook 返回 HTTP " + response.status);
  }
}
