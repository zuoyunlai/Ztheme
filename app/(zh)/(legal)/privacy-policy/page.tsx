import { Metadata } from "next";

import { pageMetadata } from "@/lib/seo";
import { SITE_CONTACT_EMAIL, SITE_REPO } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  title: "隐私政策",
  description: "Ztheme 隐私政策：收集哪些信息、第三方是谁、你的权利与删除方式。",
  path: "/privacy-policy",
});

export default function PrivacyPolicyPage() {
  return (
    <div className="container mx-auto px-4 py-12 md:px-6 md:py-20 lg:max-w-4xl">
      <h1 className="mb-6 text-3xl font-bold">隐私政策</h1>
      <p className="text-muted-foreground mb-2 text-sm">最后更新：2026 年 11 月 27 日</p>
      <p className="text-muted-foreground mb-8 text-sm">
        本政策说明 Ztheme 在你使用本网站时会收集哪些信息、如何使用与保护，以及你享有哪些权利。本中文版是唯一有效版本。
      </p>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">1. 关于我们</h2>
        <p className="text-muted-foreground">
          Ztheme 是一个开源的可视化设计系统编辑器，用于生成可落地的配色、排版与组件主题。源代码与版本记录公开在{" "}
          <a href={SITE_REPO} className="text-primary hover:underline" rel="noreferrer">
            GitHub 仓库
          </a>
          。与本政策相关的任何问题，可发送邮件至{" "}
          <a href={`mailto:${SITE_CONTACT_EMAIL}`} className="text-primary hover:underline">
            {SITE_CONTACT_EMAIL}
          </a>
          。
        </p>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">2. 我们收集哪些信息</h2>

        <h3 className="text-lg font-medium">2.1 你主动提供的信息</h3>
        <ul className="text-muted-foreground list-inside list-disc space-y-2 pl-4">
          <li>
            <strong>账号资料：</strong>邮箱地址、昵称，以及你上传的头像。头像由服务端裁剪为方形并压缩为
            WebP 或 JPEG，文件名由服务端生成，不保留你本地的原始文件名。
          </li>
          <li>
            <strong>主题内容：</strong>你保存的主题（配色、排版、圆角、阴影与品牌色集）、发布到社区的主题，以及你的点赞记录。
          </li>
          <li>
            <strong>AI 生成内容：</strong>你在 AI 对话中提交的提示词与上传的图片，会发送给模型服务商以生成主题（详见第 4 节）。
          </li>
        </ul>

        <h3 className="text-lg font-medium">2.2 登录与会话</h3>
        <ul className="text-muted-foreground list-inside list-disc space-y-2 pl-4">
          <li>你可以用邮箱加密码登录，也可以用 Google 或 GitHub 账号登录。第三方登录时，对方会向我们返回你的账号标识、昵称与头像。</li>
          <li>我们会记录会话信息，包括登录 IP、浏览器标识与创建时间，用于维持登录状态，以及「登录设备管理」里展示和撤销设备。</li>
          <li>我们不保存你的明文密码，密码以不可逆方式哈希后存储。</li>
        </ul>

        <h3 className="text-lg font-medium">2.3 使用记录</h3>
        <ul className="text-muted-foreground list-inside list-disc space-y-2 pl-4">
          <li>
            <strong>AI 用量：</strong>所使用的模型、消耗的输入与输出 token 数、发生日期，以及 AI 积分核销流水（功能、消耗积分、核销状态与请求号），用于配额统计、扣费与对账。
          </li>
          <li>
            <strong>充值与支付：</strong>购买 AI 积分包时，支付由支付宝处理。我们只保存购买入口请求号、核销请求号、商品与档位、积分数量与支付结果，不接触银行卡号、支付密码或验证码；未接入支付时不会产生任何支付数据。
          </li>
          <li>
            <strong>匿名统计：</strong>仅当站点部署方配置了统计服务时才启用（PostHog），用于页面访问量等匿名指标。开发环境不启用。
          </li>
        </ul>

        <h3 className="text-lg font-medium">2.4 只存在你浏览器里的数据</h3>
        <p className="text-muted-foreground">
          编辑器会把一些状态放在浏览器的 localStorage 里，它们不会发送到服务器，清除浏览器数据即随之删除：正在编辑的主题草稿
          （editor-storage）、按主题记住的品牌选择（brand-storage）、AI 对话内容（ai-chat-storage）、登录状态
          （auth-storage）、界面偏好（preferences-storage）、网页预览（website-preview-storage）。
        </p>
        <p className="text-muted-foreground">
          只有当你主动保存主题、发布到社区或上传头像时，相关内容才会离开你的浏览器进入我们的服务器。
        </p>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">3. 我们不做什么</h2>
        <ul className="text-muted-foreground list-inside list-disc space-y-2 pl-4">
          <li>不出售、不出租、不交易你的个人信息。</li>
          <li>不把你的数据用于广告投放，不投放广告追踪 Cookie。</li>
          <li>不会把你在 AI 里提交的内容用于二次训练。第三方模型服务商对请求的留存策略由其自行决定，因此请勿提交敏感或机密信息。</li>
        </ul>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">4. 第三方服务</h2>
        <p className="text-muted-foreground">为提供服务，我们会与以下第三方打交道，它们各自的数据处理规则以各自的隐私政策为准：</p>
        <ul className="text-muted-foreground list-inside list-disc space-y-2 pl-4">
          <li>
            <strong>Google 与 GitHub：</strong>第三方登录时返回你的账号标识、昵称与头像。
          </li>
          <li>
            <strong>支付宝：</strong>处理 AI 积分包的支付，并提供积分余额查询与核销能力；我们会向其发送应用内用户标识、商品 ID、请求号与消费说明。
          </li>
          <li>
            <strong>AI 模型服务商：</strong>可能是 DeepSeek、通义千问、Kimi、智谱、豆包，或站点部署方配置的其他兼容接口。你提交的提示词与图片会发送给他们，用于生成主题。
          </li>
          <li>
            <strong>字体 CDN（Google Fonts）：</strong>页面加载字体会向其发起请求，你的 IP 地址会因此对该服务商可见。
          </li>
          <li>
            <strong>数据库：</strong>由站点部署方自选（Postgres 或嵌入式 PGlite），存放上述业务数据。
          </li>
        </ul>
        <p className="text-muted-foreground">
          其中 AI 模型服务商可能位于中华人民共和国境外，相应数据会传输至其所在地区；支付宝支付由境内主体处理。
        </p>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">5. Cookie 的使用</h2>
        <p className="text-muted-foreground">
          本站只使用维持登录状态所必需的会话 Cookie，没有用于追踪或广告的 Cookie。上面第 2.4 节列出的编辑草稿等状态使用的是
          localStorage，不是 Cookie。
        </p>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">6. 保存期限</h2>
        <ul className="text-muted-foreground list-inside list-disc space-y-2 pl-4">
          <li>账号存续期间，我们会保存上述数据，以便你随时回来继续编辑。</li>
          <li>
            在「账号设置」页执行删除账号后：你的账号记录、关联的主题与社区发布内容、会话记录、AI
            用量记录会随数据库级联删除，头像文件会被一并删除，第三方支付平台的客户记录同步注销。该操作不可撤销。
          </li>
          <li>匿名统计数据由统计服务商按其自身保留策略处理，我们无法逐条追踪或删除。</li>
        </ul>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">7. 你的权利</h2>
        <p className="text-muted-foreground">在法律允许的范围内，你对自己的个人数据享有以下权利：</p>
        <ul className="text-muted-foreground list-inside list-disc space-y-2 pl-4">
          <li>
            <strong>查阅与更正：</strong>在「账号设置」页查看并修改昵称、头像、密码，也可查看登录设备并撤销不认识的设备。
          </li>
          <li>
            <strong>删除：</strong>随时删除整个账号及其关联数据。
          </li>
          <li>
            <strong>撤回同意：</strong>撤回对非必要处理（例如匿名统计）的同意；撤回不影响此前基于同意已进行的处理。
          </li>
          <li>
            <strong>投诉：</strong>认为我们处理你的数据不当，可以向我们反映，或向监管部门投诉。
          </li>
        </ul>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">8. 安全措施</h2>
        <ul className="text-muted-foreground list-inside list-disc space-y-2 pl-4">
          <li>网站通过 HTTPS 提供服务。</li>
          <li>密码不以明文形式保存。</li>
          <li>头像上传按文件字节校验真实类型、限制大小，并由服务端重命名与压缩。</li>
          <li>访问账号相关接口需要有效会话，且只允许操作属于自己的数据。</li>
        </ul>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">9. 未成年人</h2>
        <p className="text-muted-foreground">
          本站不面向 13 周岁以下的儿童，也不会主动收集其个人信息。若你是未成年人的监护人，发现其未经同意向我们提供了个人信息，请与我们联系。
        </p>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">10. 本政策的修改</h2>
        <p className="text-muted-foreground">
          我们可能随服务变化更新本政策。变更会在本页公布，并同步更新顶部的最后更新日期。继续使用即表示你已知悉并接受变更后的政策。
        </p>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">11. 适用法律</h2>
        <p className="text-muted-foreground">
          本政策适用中华人民共和国法律，包括《中华人民共和国个人信息保护法》《中华人民共和国数据安全法》《中华人民共和国网络安全法》等
          规定。发生争议时，双方应先友好协商解决。
        </p>
      </section>

      <section className="mb-8 space-y-4">
        <h2 className="text-xl font-semibold">12. 联系我们</h2>
        <p className="text-muted-foreground">
          对本政策或你的个人数据有疑问、想行使第 7 节中的任何权利，请发送邮件至{" "}
          <a href={`mailto:${SITE_CONTACT_EMAIL}`} className="text-primary hover:underline">
            {SITE_CONTACT_EMAIL}
          </a>
          ，或在{" "}
          <a href={`${SITE_REPO}/issues`} className="text-primary hover:underline" rel="noreferrer">
            GitHub 仓库提 issue
          </a>
          。
        </p>
      </section>

      <p className="text-muted-foreground mt-12 text-sm">继续使用本网站，即表示你确认已阅读并理解本隐私政策。</p>
    </div>
  );
}
