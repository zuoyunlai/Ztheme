import Link from "next/link";
import Logo from "@/assets/logo.svg";
import { LanguageLink } from "@/components/language-link";
import { SITE_CONTACT_EMAIL, SITE_REPO } from "@/lib/site";
import GitHubIcon from "@/assets/github.svg";

export function Footer() {
  return (
    <footer className="bg-background/95 w-full border-t-[length:var(--border-width)] backdrop-blur-sm">
      <div className="container mx-auto flex flex-col gap-8 px-4 py-10 md:px-6 lg:py-16">
        <div className="grid gap-8 sm:grid-cols-2 md:grid-cols-4">
          <div className="col-span-2 max-w-md space-y-4">
            <Link href="/" className="flex items-center gap-2 font-bold">
              <Logo className="size-6" />
              <span>Ztheme</span>
            </Link>
            <p className="text-muted-foreground text-sm">
              AI 编程时代可验证的主题层：为任何 Tailwind 项目生成配色、排版与组件主题——设计时生成，提交前验收，升级时不跑偏。
            </p>
            <div className="flex gap-4">
              <a
                href="https://github.com/zuoyunlai/Ztheme"
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <GitHubIcon className="size-5" />
                <span className="sr-only">GitHub</span>
              </a>
            </div>
          </div>
          <div className="space-y-4">
            <h2 className="text-sm font-bold">产品</h2>
            <ul className="space-y-2 text-sm">
              <li>
                <Link
                  href="/#features"
                  className="text-muted-foreground hover:text-foreground transition-colors"
                >
                  功能
                </Link>
              </li>
              <li>
                <Link
                  href="/themes"
                  className="text-muted-foreground hover:text-foreground transition-colors"
                >
                  主题目录
                </Link>
              </li>
              <li>
                <Link
                  href="/community"
                  className="text-muted-foreground hover:text-foreground transition-colors"
                >
                  示例
                </Link>
              </li>
              <li>
                <Link
                  href="/extract"
                  className="text-muted-foreground hover:text-foreground transition-colors"
                >
                  从网页提取
                </Link>
              </li>
              <li>
                <a
                  href={`${SITE_REPO}/issues`}
                  className="text-muted-foreground hover:text-foreground transition-colors"
                >
                  路线图与问题
                </a>
              </li>
            </ul>
          </div>
          <div className="space-y-4">
            <h2 className="text-sm font-bold">资源</h2>
            <ul className="space-y-2 text-sm">
              <li>
                <Link
                  href="/cli"
                  className="text-muted-foreground hover:text-foreground transition-colors"
                >
                  CLI
                </Link>
              </li>
              <li>
                <Link
                  href="/render-check"
                  className="text-muted-foreground hover:text-foreground transition-colors"
                >
                  渲染验收
                </Link>
              </li>
              <li>
                <a
                  href="https://github.com/zuoyunlai/Ztheme"
                  className="text-muted-foreground hover:text-foreground transition-colors"
                >
                  GitHub
                </a>
              </li>
              <li>
                <a
                  href={`mailto:${SITE_CONTACT_EMAIL}`}
                  className="text-muted-foreground hover:text-foreground transition-colors"
                >
                  联系我们
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-border/40 flex flex-col items-center justify-between gap-4 border-t-[length:var(--border-width)] pt-8 sm:flex-row">
          <div className="text-muted-foreground flex flex-col items-center gap-1 text-xs sm:items-start">
            <p>&copy; {new Date().getFullYear()} 派歌创意设计（东莞）有限公司 保留所有权利。</p>
            <a
              href="https://beian.miit.gov.cn/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-foreground transition-colors"
            >
              粤ICP备2026215933号-3
            </a>
          </div>
          <p className="text-muted-foreground flex items-center gap-2 text-xs">
            <Link href="/privacy-policy">隐私政策</Link>
            <span aria-hidden>·</span>
            <LanguageLink target="en" label="English" />
          </p>
        </div>
      </div>
    </footer>
  );
}
