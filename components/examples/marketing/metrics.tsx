import { SectionHeading } from "@/components/examples/marketing/section-heading";
import { Button } from "@/components/ui/button";
import { ArrowRightIcon } from "lucide-react";

const metrics = [
  { label: "12,500+", subLabel: "已完成项目数", action: "我们的客户" },
  { label: "快 38%", subLabel: "跨团队交付", action: "了解更多" },
  { label: "94%", subLabel: "用户满意度", action: "查看反馈" },
  { label: "8 个时区", subLabel: "活跃客户", action: "我们的用户" },
];

export function Metrics() {
  return (
    <section className="py-12 lg:py-20">
      <div className="mx-auto grid w-full max-w-7xl gap-9 px-5 lg:grid-cols-2 lg:px-8">
        {/* Left column: section heading and metrics */}
        <div className="flex flex-col gap-12 self-center lg:gap-16">
          <SectionHeading
            align="left"
            title="深受各地团队信赖"
            body="星海集团正在帮助数以千计的创作者与企业更快行动、更聪明地工作、更有信心地交付。"
          />

          <div className="grid gap-5 md:grid-cols-2 lg:gap-x-9 lg:gap-y-8">
            {metrics.map((metric) => (
              <div key={metric.label} className="flex flex-col items-start gap-y-0.5 border-l-[length:var(--border-width)] pl-6">
                <span className="text-3xl font-medium tracking-tight">{metric.label}</span>
                <span className="text-muted-foreground text-base text-pretty">
                  {metric.subLabel}
                </span>
                <Button variant="link" className="!px-0">
                  {metric.action} <ArrowRightIcon />
                </Button>
              </div>
            ))}
          </div>
        </div>

        {/* Right column: image */}
        <div className="bg-muted relative aspect-square overflow-hidden rounded-xl">
          <img
            src="/examples/marketing/metrics.webp"
            alt="团队协作中"
            className="size-full object-cover"
          />
        </div>
      </div>
    </section>
  );
}
