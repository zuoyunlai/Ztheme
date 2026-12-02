import { useEffect, useState } from "react";
import { TooltipWrapper } from "@/components/tooltip-wrapper";
import { Button } from "@/components/ui/button";
import { canRedoState, canUndoState, useEditorStore } from "@/store/editor-store";
import { Redo, Undo } from "lucide-react";

interface UndoRedoButtonsProps extends React.ComponentProps<typeof Button> {}

export function UndoRedoButtons({ disabled, ...props }: UndoRedoButtonsProps) {
  const undo = useEditorStore((state) => state.undo);
  const redo = useEditorStore((state) => state.redo);
  // R-09：订阅**派生布尔值**而不是 store 里的 canUndo()/canRedo() 方法。
  // 方法引用稳定，订阅它不会在 history/future 变化时触发重渲染——
  // 于是点一次撤销之后，「重做」按钮不会重新启用（功能回归）。
  // 判定实现仍只有一份：纯函数从 store 导出，这里直接复用。
  const canUndo = useEditorStore(canUndoState);
  const canRedo = useEditorStore(canRedoState);

  // 服务端渲染时历史栈一定是空的（persisted store 还没恢复），客户端恢复后可能非空。
  // 直接按 canUndo() 渲染会让服务端输出 disabled=""、客户端输出 disabled={false}，
  // 触发 React 的属性水合不匹配（且这种差异不会被修补，按钮会一直是禁用态）。
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <div className="flex items-center gap-1">
      <TooltipWrapper label="撤销" asChild>
        <Button
          variant="ghost"
          size="icon"
          disabled={!mounted || disabled || !canUndo}
          {...props}
          onClick={undo}
        >
          <Undo className="h-4 w-4" />
        </Button>
      </TooltipWrapper>

      <TooltipWrapper label="重做" asChild>
        <Button
          variant="ghost"
          size="icon"
          disabled={!mounted || disabled || !canRedo}
          {...props}
          onClick={redo}
        >
          <Redo className="h-4 w-4" />
        </Button>
      </TooltipWrapper>
    </div>
  );
}
