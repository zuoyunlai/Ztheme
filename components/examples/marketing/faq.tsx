import { SectionHeading } from "@/components/examples/marketing/section-heading";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  CircleDollarSignIcon,
  CodeXmlIcon,
  HandPlatterIcon,
  LockIcon,
  SparklesIcon,
  UserIcon,
  type LucideIcon,
} from "lucide-react";

const faqs: { icon: LucideIcon; title: string; description: string }[] = [
  {
    icon: SparklesIcon,
    title: "什么是星海 AI？",
    description:
      "星海 AI 是一个个人 AI 工作台，帮助个人和团队减少上下文切换、看清问题、更快完成项目。",
  },
  {
    icon: UserIcon,
    title: "星海 AI 适合谁？",
    description:
      "它面向创作者、团队和各类规模的企业，帮助他们简化流程、做出更明智的决策。",
  },
  {
    icon: CircleDollarSignIcon,
    title: "费用是多少？",
    description:
      "我们提供从 199 元起的一次性灵活方案，详见定价部分。",
  },
  {
    icon: CodeXmlIcon,
    title: "使用星海 AI 需要技术背景吗？",
    description:
      "完全不需要。星海 AI 开箱即用，几乎无需配置，并能与你已有的工具集成。",
  },
  {
    icon: HandPlatterIcon,
    title: "可以先试用再购买吗？",
    description: "可以——我们提供演示，让你看看星海 AI 如何融入你的工作流。",
  },
  {
    icon: LockIcon,
    title: "星海 AI 如何处理我的数据？",
    description:
      "你的隐私与安全是我们的首要任务。所有数据都经过加密，绝不与第三方共享。",
  },
];

const contactAvatars = [
  { src: "/examples/avatars/cartoon-2.webp", fallback: "01" },
  { src: "/examples/avatars/cartoon-3.webp", fallback: "02" },
  { src: "/examples/avatars/cartoon-4.webp", fallback: "03" },
];

export function FAQ() {
  return (
    <section className="py-12 lg:py-20">
      <div className="mx-auto flex max-w-7xl flex-col gap-12 px-5 lg:gap-16 lg:px-8">
        <SectionHeading align="left" tagline="Support" title="常见问题" />

        {/* FAQs */}
        <div className="grid gap-y-12 md:grid-cols-2 md:gap-9 lg:grid-cols-3">
          {faqs.map((faq) => (
            <div key={faq.title} className="flex max-w-xl flex-col items-start gap-4 text-left">
              <div className="bg-muted flex size-16 shrink-0 items-center justify-center rounded-lg border-[length:var(--border-width)]">
                <faq.icon className="text-primary size-6" />
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="text-xl font-medium tracking-tight text-balance">{faq.title}</h3>
                <p className="text-muted-foreground text-base text-pretty">{faq.description}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Contact banner */}
        <div className="bg-background flex flex-col items-center gap-9 rounded-xl border-[length:var(--border-width)] px-5 py-9 lg:px-9">
          <div className="flex -space-x-2">
            {contactAvatars.map((avatar) => (
              <Avatar key={avatar.fallback} className="ring-background ring-2 grayscale">
                <AvatarImage src={avatar.src} className="object-cover" />
                <AvatarFallback>{avatar.fallback}</AvatarFallback>
              </Avatar>
            ))}
          </div>

          <SectionHeading
            title="想了解更多？"
            body="我们的团队会帮你找到需要的答案。"
            className="max-w-xl"
          />

          <Button className="max-sm:w-full">联系我们</Button>
        </div>
      </div>
    </section>
  );
}
