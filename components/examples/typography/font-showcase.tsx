import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";

export function DemoFontShowcase() {
  return (
    <Card className="flex flex-1 flex-col">
      <CardHeader>
        <CardTitle>字体展示</CardTitle>
        <CardDescription>以多种样式查看主题字体</CardDescription>
      </CardHeader>
      <CardContent className="flex-coloverflow-hidden flex flex-1 px-0">
        <ScrollArea className="flex size-full max-h-100 flex-1 flex-col px-6">
          <div className="space-y-4">
            <div>
              <h3 className="text-muted-foreground mb-2 text-lg font-semibold">无衬线</h3>
              <div className="space-y-1 font-sans">
                <div className="text-normal line-clamp-1 font-light">细体文字</div>
                <div className="text-normal line-clamp-1">常规文字</div>
                <div className="text-normal line-clamp-1 font-medium">中等字重文字</div>
                <div className="text-normal line-clamp-1 font-semibold">半粗文字</div>
                <div className="text-normal line-clamp-1 font-bold">粗体文字</div>
              </div>
            </div>

            <div>
              <h3 className="text-muted-foreground mb-2 text-lg font-semibold">衬线</h3>
              <div className="space-y-1 font-serif">
                <div className="text-normal line-clamp-1 font-light">细体文字</div>
                <div className="text-normal line-clamp-1">常规文字</div>
                <div className="text-normal line-clamp-1 font-medium">中等字重文字</div>
                <div className="text-normal line-clamp-1 font-semibold">半粗文字</div>
                <div className="text-normal line-clamp-1 font-bold">粗体文字</div>
              </div>
            </div>

            <div>
              <h3 className="text-muted-foreground mb-2 text-lg font-semibold">等宽</h3>
              <div className="space-y-1 font-mono">
                <div className="text-normal line-clamp-1 font-light">细体文字</div>
                <div className="text-normal line-clamp-1">常规文字</div>
                <div className="text-normal line-clamp-1 font-medium">中等字重文字</div>
                <div className="text-normal line-clamp-1 font-semibold">半粗文字</div>
                <div className="text-normal line-clamp-1 font-bold">粗体文字</div>
              </div>
            </div>
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
