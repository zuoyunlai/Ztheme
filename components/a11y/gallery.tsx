import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";

/**
 * 无障碍审计的固定组件画廊（不是产品页面的一部分）。
 *
 * 为什么固定：主题维度要跨 42 套 × 亮暗各跑一次 axe，样本必须**可复现**。
 * 这里只用 design system 自己的组件与 token（按钮各 variant、表单、徽章、卡片、
 * 表格、次级文字），不读 store、不发请求、不渲染 portal——portal 会逃出作用域，
 * 让「按主题隔离」的 CSS 变量失效。
 */
export function A11yGallery({ scope }: { scope: "light" | "dark" }) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-8 px-6 py-10">
      <header className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight">组件样本</h2>
        <p className="text-muted-foreground text-sm">
          固定画廊：按钮、表单、徽章、卡片、表格、次级文字。
        </p>
      </header>

      <div className="space-y-3">
        <h3 id={`gallery-${scope}-buttons`} className="text-base font-semibold">
          按钮
        </h3>
        <div className="flex flex-wrap items-center gap-3">
          <Button>默认</Button>
          <Button variant="secondary">次要</Button>
          <Button variant="destructive">危险</Button>
          <Button variant="outline">描边</Button>
          <Button variant="ghost">幽灵</Button>
          <Button variant="link">链接</Button>
          <Button size="sm">小号</Button>
          <Button disabled>禁用</Button>
        </div>
      </div>

      <Separator />

      <div className="space-y-3">
        <h3 id={`gallery-${scope}-forms`} className="text-base font-semibold">
          表单
        </h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`${scope}-email`}>邮箱</Label>
            <Input id={`${scope}-email`} type="email" placeholder="you@example.com" />
            <p className="text-muted-foreground text-xs">只用于示例，不会提交。</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${scope}-disabled`}>禁用输入</Label>
            <Input id={`${scope}-disabled`} disabled defaultValue="只读内容" />
            <p className="text-muted-foreground text-xs">禁用态也要能看清标签。</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox id={`${scope}-agree`} />
          <Label htmlFor={`${scope}-agree`}>我已阅读并同意示例条款</Label>
        </div>
      </div>

      <Separator />

      <div className="space-y-3">
        <h3 id={`gallery-${scope}-badges`} className="text-base font-semibold">
          徽章与卡片
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <Badge>默认</Badge>
          <Badge variant="secondary">次要</Badge>
          <Badge variant="destructive">危险</Badge>
          <Badge variant="outline">描边</Badge>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>卡片标题</CardTitle>
            <CardDescription>卡片描述用次级文字，正是契约里 muted 那一对。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-sm">正文段落：用 foreground 压 background。</p>
            <p className="bg-muted text-muted-foreground rounded-md p-3 text-sm">
              次级底上的次级文字：`muted-foreground / muted`。
            </p>
            <p className="bg-accent text-accent-foreground rounded-md p-3 text-sm">
              强调底上的强调文字：`accent-foreground / accent`。
            </p>
            <p className="bg-destructive text-destructive-foreground rounded-md p-3 text-sm">
              危险底上的白字：`destructive-foreground / destructive`。
            </p>
          </CardContent>
        </Card>
      </div>

      <Separator />

      <div className="space-y-3">
        <h3 id={`gallery-${scope}-table`} className="text-base font-semibold">
          表格
        </h3>
        <div className="overflow-x-auto rounded-md border-[length:var(--border-width)]">
          <table className="w-full text-sm">
            <caption className="text-muted-foreground px-3 py-2 text-left text-xs">
              最近三次发布
            </caption>
            <thead className="bg-muted">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  主题
                </th>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  状态
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  日期
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t-[length:var(--border-width)]">
                <td className="px-3 py-2">modern-minimal</td>
                <td className="px-3 py-2">已发布</td>
                <td className="px-3 py-2 text-right tabular-nums">2026-12-01</td>
              </tr>
              <tr className="border-t-[length:var(--border-width)]">
                <td className="px-3 py-2">twitter</td>
                <td className="px-3 py-2">草稿</td>
                <td className="px-3 py-2 text-right tabular-nums">2026-11-28</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-2">
        <h3 id={`gallery-${scope}-links`} className="text-base font-semibold">
          链接与焦点
        </h3>
        <p className="text-sm">
          行内链接：
          <a className="underline underline-offset-4" href={`#gallery-${scope}-links`}>
            跳到本节
          </a>
          ；键盘 Tab 到按钮应有可见焦点环。
        </p>
      </div>
    </div>
  );
}
