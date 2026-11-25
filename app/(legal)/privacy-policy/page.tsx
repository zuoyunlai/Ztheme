import { Metadata } from "next";

export const metadata: Metadata = {
  title: "隐私政策 | tweakcn",
  description: "tweakcn 隐私政策。",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="container mx-auto px-4 py-12 md:px-6 md:py-20 lg:max-w-4xl">
      <h1 className="mb-6 text-3xl font-bold">隐私政策</h1>
      <p className="text-muted-foreground mb-2 text-sm">最后更新：2025 年 4 月 24 日</p>
      <p className="text-muted-foreground mb-8 text-sm">
        本页为英文原版的中文译文，仅供参考；如有歧义，以英文原版为准。
      </p>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">1. 引言</h2>
        <p className="text-muted-foreground">
          我们重视你的隐私，并承诺保护你的个人数据。本隐私政策说明当你使用我们的网站时，我们如何收集、使用和保护你的信息，以及你享有的隐私权利及法律如何保护这些权利。
        </p>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">2. 数据收集</h2>
        <p className="text-muted-foreground">
          当你使用我们的网站时，我们会收集并处理以下类型的数据：
        </p>
        <ul className="text-muted-foreground list-inside list-disc space-y-2 pl-4">
          <li>
            <strong>网站分析：</strong> 我们通过 PostHog 收集匿名用户数据。
          </li>
          <li>
            <strong>账号认证数据：</strong> 当你注册时，我们会收集邮箱地址等必要信息。
          </li>
        </ul>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">3. 数据共享与传输</h2>
        <p className="text-muted-foreground">
          我们不会出售、出租或交易你的个人信息。但我们可能会与可信的第三方共享数据，以处理支付或代我们提供其他服务。我们确保所有合作的第三方服务商都遵守数据保护标准，符合相关法律要求，例如印度《2000 年信息技术法》《2023 年数字个人数据保护法》或其他适用法律。
        </p>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">4. 数据安全</h2>
        <p className="text-muted-foreground">
          我们已按风险等级采取了适当的技术和组织措施，保护你的个人数据免遭未经授权的访问、丢失或滥用。
        </p>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">5. 数据保护</h2>
        <p className="text-muted-foreground">对于你的个人数据，你享有以下权利：</p>
        <ul className="text-muted-foreground list-inside list-disc space-y-2 pl-4">
          <li>
            <strong>访问权：</strong> 你有权索取我们所持有的你的个人数据副本。
          </li>
          <li>
            <strong>更正权：</strong> 如果你的数据有误或不完整，你可以要求更新。
          </li>
          <li>
            <strong>删除权：</strong> 你可以要求我们删除你的个人数据，法律另有规定的除外。
          </li>
          <li>
            <strong>反对权：</strong> 你可以反对我们为特定目的处理你的个人数据。
          </li>
          <li>
            <strong>限制处理权：</strong> 在特定条件下，你可以要求我们限制对你数据的使用。
          </li>
          <li>
            <strong>数据可携权：</strong> 在适用情况下，你有权将个人数据转移给其他服务商。
          </li>
          <li>
            <strong>撤回同意：</strong> 你可以随时撤回对我们处理你个人数据的同意。
          </li>
        </ul>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">6. Cookie</h2>
        <p className="text-muted-foreground">
          我们的网站使用用于账号认证和会话管理所必需的 Cookie。这些 Cookie 用于维持你的登录状态并保障账号的安全访问。我们不使用用于追踪或广告的 Cookie。
        </p>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">7. 本隐私政策的修改</h2>
        <p className="text-muted-foreground">
          我们可能会不定期更新本隐私政策。任何变更都会在此页面公布，并同步更新生效日期。你继续使用即视为知晓并接受相关变更。
        </p>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">8. 联系我们</h2>
        <p className="text-muted-foreground">
          如果你对本隐私政策有任何疑问或顾虑，请通过{" "}
          <a href="mailto:sahaj@tweakcn.com" className="text-primary hover:underline">
            sahaj@tweakcn.com
          </a>{" "}
          与我们联系。
        </p>
      </section>

      <p className="text-muted-foreground mt-12 text-sm">
        继续使用本网站，即表示你确认已阅读并理解本隐私政策。
      </p>
    </div>
  );
}
