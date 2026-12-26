import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Bookmark, Calendar, Clock, Heart, MessageCircle, Share2 } from "lucide-react";
import Image from "next/image";

export function BlogPost() {
  return (
    <Card className="bg-background flex min-h-screen flex-col overflow-hidden">
      <div className="bg-card flex items-center justify-between border-b-[length:var(--border-width)] px-4 py-2">
        <div className="flex items-center gap-3">
          <div className="flex gap-2">
            <div className="size-3 rounded-full bg-red-500"></div>
            <div className="size-3 rounded-full bg-yellow-500"></div>
            <div className="size-3 rounded-full bg-green-500"></div>
          </div>
        </div>
      </div>
      <div className="@container container mx-auto max-w-4xl px-4 py-8">
        <article className="space-y-8">
          {/* Header */}
          <header className="space-y-6">
            <div className="flex flex-wrap gap-2">
              <Badge variant="secondary">技术</Badge>
              <Badge variant="outline">Web 开发</Badge>
              <Badge variant="outline">React</Badge>
            </div>

            <h1 className="text-4xl leading-tight font-bold tracking-tight @md:text-5xl @lg:text-6xl">
              Web 开发的未来：拥抱现代技术
            </h1>

            <p className="text-muted-foreground text-xl leading-relaxed">
              看看前沿技术如何重塑 Web 开发的版图——从 AI 驱动的工具到彻底改变我们建站方式的革命性框架。
            </p>

            {/* Author and Meta */}
            <div className="flex flex-col justify-between gap-4 pt-4 @sm:flex-row @sm:items-center">
              <div className="flex items-center gap-3">
                <Avatar className="h-12 w-12">
                  <AvatarImage src="/placeholder.svg?height=48&width=48" alt="作者" />
                  <AvatarFallback>JD</AvatarFallback>
                </Avatar>
                <div>
                  <p className="font-semibold">李静</p>
                  <p className="text-muted-foreground text-sm">资深开发者</p>
                </div>
              </div>

              <div className="text-muted-foreground flex items-center gap-4 text-sm">
                <div className="flex items-center gap-1">
                  <Calendar className="h-4 w-4" />
                  <span>2024 年 12 月 15 日</span>
                </div>
                <div className="flex items-center gap-1">
                  <Clock className="h-4 w-4" />
                  <span>8 分钟阅读</span>
                </div>
              </div>
            </div>
          </header>

          <Separator />

          {/* Featured Image */}
          <div className="relative aspect-video overflow-hidden rounded-lg">
            <Image
              src="/placeholder.svg?height=600&width=1200"
              alt="题图"
              fill
              className="object-cover"
            />
          </div>

          {/* Content */}
          <div className="prose prose-gray dark:prose-invert max-w-none">
            <p className="text-lg leading-relaxed">
              此处为示例段落，用于展示正文的排版效果。文字内容仅作占位，不承载实际信息，可替换为你自己的文案。
            </p>

            <h2 className="mt-8 mb-4 text-2xl font-bold">现代框架的演进</h2>

            <p>
              这一段同样是占位文本，用来观察行高、字距与段落间距在真实阅读场景下的表现，便于评估整体排版是否舒适。
            </p>

            <blockquote className="border-primary my-6 border-l-4 pl-6 text-lg italic">
              「预测未来最好的方式就是创造它。在 Web 开发里，我们不只是跟随趋势——我们在定义趋势。」
            </blockquote>

            <h3 className="mt-6 mb-3 text-xl font-semibold">塑造未来的关键技术</h3>

            <ul className="my-4 space-y-2">
              <li>AI 与机器学习的融合</li>
              <li>边缘计算与无服务器架构</li>
              <li>渐进式 Web 应用（PWA）</li>
              <li>用于高性能场景的 WebAssembly</li>
              <li>CSS 新特性与容器查询</li>
            </ul>

            <p>
              继续以示例文字填充版面，确认长段落在窄屏下的换行与可读性，避免出现孤行或过度拥挤。
            </p>

            <div className="my-8">
              <Card>
                <CardContent className="p-6">
                  <h4 className="mb-2 font-semibold">💡 Pro Tip</h4>
                  <p className="text-muted-foreground text-sm">
                    始终跟进最新的 Web 标准与最佳实践。Web 开发领域变化极快，持续学习才是保持竞争力的关键。
                  </p>
                </CardContent>
              </Card>
            </div>

            <h2 className="mt-8 mb-4 text-2xl font-bold">展望未来</h2>

            <p>
              示例段落，用于检验引用块与正文之间的节奏。内容本身没有含义，替换成真实文案即可。
            </p>

            <p>
              最后一段占位文字，用来确认文章结尾处的留白是否合适，以及分享与操作区的位置是否自然。
            </p>
          </div>

          <Separator />

          {/* Engagement Actions */}
          <div className="flex flex-col items-start justify-between gap-4 @sm:flex-row @sm:items-center">
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" className="gap-2">
                <Heart className="h-4 w-4" />
                <span>42</span>
              </Button>
              <Button variant="ghost" size="sm" className="gap-2">
                <MessageCircle className="h-4 w-4" />
                <span>12</span>
              </Button>
              <Button variant="ghost" size="sm" className="gap-2">
                <Share2 className="h-4 w-4" />
                <span>分享</span>
              </Button>
            </div>

            <Button variant="outline" size="sm" className="gap-2">
              <Bookmark className="h-4 w-4" />
              <span>稍后阅读</span>
            </Button>
          </div>

          {/* Author Bio */}
          <Card>
            <CardContent className="p-6">
              <div className="flex flex-col gap-4 @sm:flex-row">
                <Avatar className="h-16 w-16">
                  <AvatarImage src="/placeholder.svg?height=64&width=64" alt="作者" />
                  <AvatarFallback>JD</AvatarFallback>
                </Avatar>
                <div className="flex-1">
                  <h3 className="text-lg font-semibold">李静</h3>
                  <p className="text-muted-foreground mb-2">资深开发者与技术作者</p>
                  <p className="text-sm">
                    简是一位热爱开发的工程师，在 Web 开发领域有八年多经验。她专注 React、TypeScript 与现代 Web 技术；不写代码时，她喜欢写文章分享技术趋势。
                  </p>
                </div>
                <Button variant="outline" size="sm" className="self-start">
                  关注
                </Button>
              </div>
            </CardContent>
          </Card>
        </article>
      </div>
    </Card>
  );
}
