import { ThemeEditorPreviewProps } from "@/types/theme";
import { Settings, Info, AlertTriangle, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";

interface ComponentsShowcaseProps {
  styles: ThemeEditorPreviewProps["styles"];
  currentMode: ThemeEditorPreviewProps["currentMode"];
}

const ComponentsShowcase = ({ styles, currentMode }: ComponentsShowcaseProps) => {
  if (!styles || !styles[currentMode]) {
    return null;
  }

  return (
    <div className="space-y-6">
      {/* Button showcase */}
      <section className="space-y-3">
        <h3 className="text-sm font-medium border-b pb-2">
          按钮与交互元素
        </h3>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <Button variant="default">主要</Button>
            <Button variant="secondary">次要</Button>
            <Button variant="outline">描边</Button>
            <Button variant="ghost">幽灵</Button>
            <Button variant="link">链接</Button>
            <Button variant="destructive">删除</Button>
          </div>
          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-2">
              <Switch id="notifications" />
              <label htmlFor="notifications">通知</label>
            </div>
            <div className="flex items-center space-x-2">
              <Switch id="darkmode" />
              <label htmlFor="darkmode">深色模式</label>
            </div>
          </div>
        </div>
      </section>

      {/* Cards & Containers */}
      <section className="space-y-3">
        <h3 className="text-sm font-medium border-b pb-2">卡片与容器</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card>
            <CardHeader>
              <CardTitle>功能卡片</CardTitle>
              <CardDescription>
                使用弱化前景色的卡片描述
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-sm">
                这张卡片展示了卡片背景色与前景色，内容使用常规正文。
              </p>
            </CardContent>
            <CardFooter className="flex justify-between">
              <Button variant="ghost">取消</Button>
              <Button>继续</Button>
            </CardFooter>
          </Card>

          <div className="space-y-3">
            <div
              className="rounded-lg p-4"
              style={{
                backgroundColor: styles[currentMode].popover,
                color: styles[currentMode]["popover-foreground"],
                border: `1px solid ${styles[currentMode].border}`,
              }}
            >
              <h4 className="text-sm font-medium mb-2">浮层容器</h4>
              <p className="text-xs">
                该容器展示了浮层的配色与样式。
              </p>
            </div>

            <div
              className="rounded-lg p-4"
              style={{
                backgroundColor: styles[currentMode].muted,
                color: styles[currentMode]["muted-foreground"],
              }}
            >
              <h4 className="text-sm font-medium mb-2">弱化容器</h4>
              <p className="text-xs">
                使用弱化背景与前景色的容器。
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Status Indicators */}
      <section className="space-y-3">
        <h3 className="text-sm font-medium border-b pb-2">
          状态指示与提示
        </h3>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Badge>默认徽章</Badge>
            <Badge variant="secondary">次要</Badge>
            <Badge variant="outline">描边</Badge>
            <Badge variant="destructive">错误</Badge>
            <Badge className="bg-blue-500 hover:bg-blue-600">自定义</Badge>
          </div>

          <div className="space-y-3">
            <Alert>
              <Info className="h-4 w-4" />
              <AlertTitle>信息</AlertTitle>
              <AlertDescription>
                使用默认样式的标准提示。
              </AlertDescription>
            </Alert>

            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>错误</AlertTitle>
              <AlertDescription>
                展示错误状态配色的危险提示。
              </AlertDescription>
            </Alert>

            <div
              className="rounded-lg border p-4 flex items-start gap-3"
              style={{
                borderColor: styles[currentMode].border,
                backgroundColor: `${styles[currentMode].accent}20`,
              }}
            >
              <Star className="h-5 w-5 text-yellow-500 shrink-0" />
              <div>
                <h5 className="font-medium text-sm">成功提示</h5>
                <p className="text-xs mt-1">
                  使用强调色与不透明度修饰的自定义提示。
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Data Display */}
      <section className="space-y-3">
        <h3 className="text-sm font-medium border-b pb-2">数据展示</h3>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>用户</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>角色</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell className="font-medium">Alex Johnson</TableCell>
              <TableCell>
                <Badge variant="outline" className="bg-green-500/10 text-green-600">
                  启用
                </Badge>
              </TableCell>
              <TableCell>管理员</TableCell>
              <TableCell className="text-right">
                <Button variant="ghost" size="sm">
                  <Settings className="h-4 w-4" />
                </Button>
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="font-medium">Sarah Chen</TableCell>
              <TableCell>
                <Badge
                  variant="outline"
                  className="bg-destructive/10 text-destructive"
                >
                  停用
                </Badge>
              </TableCell>
              <TableCell>用户</TableCell>
              <TableCell className="text-right">
                <Button variant="ghost" size="sm">
                  <Settings className="h-4 w-4" />
                </Button>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </section>
    </div>
  );
};

export default ComponentsShowcase;
