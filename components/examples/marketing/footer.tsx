import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { LinkedinIcon, TwitterIcon, ZapIcon } from "lucide-react";

const navigation = [
  {
    title: "产品",
    links: [
      { label: "功能" },
      { label: "定价" },
      { label: "集成", badge: "新" },
      { label: "演示" },
    ],
  },
  {
    title: "公司",
    links: [{ label: "关于我们" }, { label: "招聘" }, { label: "博客" }, { label: "媒体" }],
  },
  {
    title: "资源",
    links: [
      { label: "帮助中心" },
      { label: "常见问题" },
      { label: "指南" },
      { label: "社区" },
    ],
  },
  {
    title: "法律",
    links: [
      { label: "隐私政策" },
      { label: "服务条款" },
      { label: "安全" },
      { label: "Cookie 设置" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="bg-background w-full py-12 lg:py-20" aria-label="网站页脚">
      <div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 lg:gap-9 lg:px-8">
        {/* Navigation */}
        <nav
          className="grid gap-12 md:grid-cols-2 lg:grid-cols-4 lg:gap-9"
          aria-label="页脚导航"
        >
          {navigation.map((section) => (
            <div key={section.title} className="flex flex-col gap-2.5">
              <h3 className="text-muted-foreground text-sm font-medium">{section.title}</h3>
              <ul className="flex flex-col gap-3">
                {section.links.map((link) => (
                  <li key={link.label} className="text-base">
                    <a href="#" className="flex items-center gap-1">
                      {link.label}
                      {"badge" in link && <Badge variant="outline">{link.badge}</Badge>}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <Separator aria-hidden="true" />

        {/* Logo, social links, and copyright */}
        <div className="flex flex-col gap-9 md:flex-row md:items-center md:justify-between">
          <a href="#" aria-label="返回首页" className="flex shrink-0 items-center gap-1">
            <ZapIcon className="text-primary size-5" />
            <span className="text-primary text-sm font-medium whitespace-nowrap">星海集团</span>
          </a>

          <div className="flex flex-col gap-4 md:flex-row md:items-center">
            <div className="flex items-center gap-3 md:gap-4">
              <LinkedinIcon className="size-4" />
              <TwitterIcon className="size-4" />
            </div>
            <p className="text-muted-foreground text-sm">
              © 2025 星海集团 版权所有。
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
