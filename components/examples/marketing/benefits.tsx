import { SectionHeading } from "@/components/examples/marketing/section-heading";
import { Separator } from "@/components/ui/separator";
import { ActivityIcon, DatabaseIcon, UsersIcon, WorkflowIcon, type LucideIcon } from "lucide-react";

const subFeatures: { icon: LucideIcon; title: string; description: string }[] = [
  {
    icon: ActivityIcon,
    title: "更智能的分析",
    description:
      "用 AI 洞察把数据变清晰，帮你更快、更自信地行动。",
  },
  {
    icon: WorkflowIcon,
    title: "顺畅的工作流",
    description: "不必在多个应用和工具之间反复切换，保持专注。",
  },
  {
    icon: UsersIcon,
    title: "团队对齐",
    description:
      "用唯一的事实来源让团队在项目和决策上保持一致。",
  },
  {
    icon: DatabaseIcon,
    title: "清晰的决策支持",
    description:
      "项目卡住很少是因为不够努力，而是因为看不清。星海集团提供 AI 驱动的洞察。",
  },
];

export function Benefits() {
  return (
    <section className="py-12 lg:py-20">
      <div className="mx-auto flex max-w-7xl flex-col gap-12 px-5 lg:gap-16 lg:px-8">
        <SectionHeading
          tagline="Benefits"
          title="按你的方式工作的 AI"
          body="星海集团替你做掉杂活，让你清楚看到真正重要的事。"
        />

        {/* Benefits */}
        <div className="grid w-full gap-5 md:grid-cols-[1fr_auto_1fr] md:border-b-[length:var(--border-width)] lg:gap-9">
          <BenefitCard
            title="智能排优先级"
            body="用理解你目标与上下文的 AI，清楚知道下一步该做什么，让星海集团帮你更聪明地排优先级。"
            image="/examples/marketing/benefit-1.webp"
          />

          <Separator orientation="vertical" className="hidden h-full md:block" />
          <Separator className="w-full md:hidden" />

          <BenefitCard
            title="无痛集成"
            body="星海集团与你团队已在用的工具无缝打通，没有陡峭的学习曲线。"
            image="/examples/marketing/benefit-2.webp"
          />
        </div>

        {/* Sub features */}
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4 lg:gap-9">
          {subFeatures.map((feature) => (
            <div key={feature.title} className="flex max-w-xl flex-col gap-3">
              <h3 className="flex items-center gap-2 text-lg font-medium tracking-tight text-balance">
                <feature.icon className="size-6 shrink-0" />
                {feature.title}
              </h3>
              <p className="text-muted-foreground text-base text-pretty">{feature.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function BenefitCard({ title, body, image }: { title: string; body: string; image: string }) {
  return (
    <div className="@container/benefit-card">
      <div className="flex flex-col gap-5 py-5 lg:py-9 @xl/benefit-card:gap-6">
        <div className="flex flex-1 flex-col gap-1.5">
          <h3 className="text-3xl font-medium tracking-tight">{title}</h3>
          <p className="text-muted-foreground text-lg">{body}</p>
        </div>

        <div className="bg-muted relative aspect-square size-full overflow-hidden rounded-lg">
          <img src={image} className="size-full object-cover" alt={title} />
        </div>
      </div>
    </div>
  );
}
