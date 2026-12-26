"use client";

import { useState } from "react";
import { Link2, Loader2, Plus, Settings2, Sparkles, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PRO_UPSELL_HINT_SHORT } from "@/utils/pro-upsell";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/use-toast";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useBrandFromUrl } from "@/hooks/use-brand-from-url";
import { useBrandStore } from "@/store/brand-store";
import { useEditorStore } from "@/store/editor-store";
import type { ThemeStyleProps, ThemeStyles } from "@/types/theme";
import { composeBrandStyles, createBrandFromBase } from "@/utils/brand-compose";

const BASE = "__base__";
const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
type BrandMap = NonNullable<ThemeStyles["brands"]>;

/**
 * 品牌选择器 + 品牌管理。
 *
 * 设计取舍（A2 方案）：不另开编辑页，就在同一套面板上切「正在编辑的集」。
 * 切品牌只影响颜色（品牌本来就只存颜色），排版、圆角、阴影仍归默认集。
 */
export function BrandBar() {
  const { toast } = useToast();
  const { copyToClipboard } = useCopyToClipboard({
    errorMessage: {
      title: "复制失败",
      description: "浏览器不允许写剪贴板，手动复制地址栏即可。",
    },
  });
  const brands = useEditorStore((state) => state.themeState.styles.brands);
  const setThemeState = useEditorStore((state) => state.setThemeState);
  const activeBrand = useBrandStore((state) => state.activeBrand);
  const setActiveBrand = useBrandStore((state) => state.setActiveBrand);
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const [aiId, setAiId] = useState("");
  const [aiGoal, setAiGoal] = useState("");
  const [deriving, setDeriving] = useState(false);

  useBrandFromUrl();

  const brandIds = Object.keys(brands ?? {}).sort();

  const writeBrands = (next: BrandMap) => {
    const prev = useEditorStore.getState().themeState;
    setThemeState({ ...prev, styles: { ...prev.styles, brands: next } });
  };

  const handleCreate = () => {
    const id = draft.trim();
    if (!ID_PATTERN.test(id)) {
      toast({ title: "品牌 id 不合法", description: "只能用小写字母、数字和连字符，如 acme 或 acme-cn。" });
      return;
    }
    if (brands?.[id]) {
      toast({ title: "该品牌已存在", description: id });
      return;
    }
    const styles = useEditorStore.getState().themeState.styles;
    writeBrands({ ...(brands ?? {}), [id]: createBrandFromBase(styles) });
    setActiveBrand(id);
    setDraft("");
  };

  const handleRename = (from: string, to: string) => {
    const id = to.trim();
    if (id === from) return;
    if (!ID_PATTERN.test(id) || brands?.[id]) {
      toast({ title: "改不了这个 id", description: id ? "格式不合法或已存在。" : "不能为空。" });
      return;
    }
    const next: BrandMap = {};
    for (const [key, value] of Object.entries(brands ?? {})) {
      next[key === from ? id : key] = value;
    }
    writeBrands(next);
    if (activeBrand === from) setActiveBrand(id);
  };

  // 品牌选择现在是「可分享 + 可记忆」的：把当前地址连 ?brand= 一起给出去，
  // 对方打开就直接落到同一个品牌（没有参数时回落他自己的上次选择）。
  const handleCopyLink = async () => {
    if (typeof window === "undefined") return;
    await copyToClipboard(window.location.href, {
      title: "链接已复制",
      description: activeBrand
        ? `打开这条链接会直接编辑品牌 ${activeBrand}`
        : "打开这条链接会编辑默认集。",
    });
  };

  const handleDelete = (id: string) => {
    const next = { ...(brands ?? {}) };
    delete next[id];
    writeBrands(next);
    if (activeBrand === id) setActiveBrand(null);
  };

  const handleDerive = async () => {
    const id = aiId.trim();
    if (!ID_PATTERN.test(id)) {
      toast({ title: "品牌 id 不合法", description: "先填一个 id，如 acme-warm。" });
      return;
    }
    if (brands?.[id]) {
      toast({ title: "该品牌已存在", description: id });
      return;
    }
    if (!aiGoal.trim()) {
      toast({ title: "先写一句目标", description: "例如「更暖的橙色」或「同色系更深的蓝」。" });
      return;
    }

    setDeriving(true);
    try {
      const styles = useEditorStore.getState().themeState.styles;
      const base = composeBrandStyles(styles, activeBrand);
      const res = await fetch("/api/ai/derive-brand", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          goal: aiGoal.trim(),
          base: { light: base.light, dark: base.dark },
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { light?: Partial<ThemeStyleProps>; dark?: Partial<ThemeStyleProps>; message?: string }
        | null;

      if (!res.ok) {
        throw new Error(
          res.status === 401
            ? "请先登录后再使用 AI 推导。"
            : (data?.message ??
              (res.status === 402 ? PRO_UPSELL_HINT_SHORT : "推导失败，请稍后再试。"))
        );
      }

      const light = data?.light ?? {};
      const dark = data?.dark ?? {};
      if (Object.keys(light).length === 0 && Object.keys(dark).length === 0) {
        throw new Error("模型没有给出可用颜色，请换个描述再试。");
      }

      writeBrands({ ...(brands ?? {}), [id]: { light, dark } });
      setActiveBrand(id);
      setAiId("");
      setAiGoal("");
      setOpen(false);
      toast({ title: "已生成品牌 " + id, description: "颜色只存在本地，保存主题后才会落库。" });
    } catch (error) {
      toast({ title: "AI 推导失败", description: (error as Error).message });
    } finally {
      setDeriving(false);
    }
  };

  return (
    <div className="flex items-center gap-2 border-b-[length:var(--border-width)] px-4 py-2">
      <span className="text-muted-foreground text-xs">品牌</span>
      <Select
        value={activeBrand ?? BASE}
        onValueChange={(value) => setActiveBrand(value === BASE ? null : value)}
      >
        <SelectTrigger aria-label="选择品牌" className="h-8 w-[150px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={BASE}>默认</SelectItem>
          {brandIds.map((id) => (
            <SelectItem key={id} value={id}>
              {id}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Button
        variant="ghost"
        size="sm"
        className="h-8 gap-1"
        onClick={handleCopyLink}
        title="复制当前品牌链接，发出去对方打开就是同一个品牌"
      >
        <Link2 className="size-4" />
        复制链接
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="ghost" size="sm" className="h-8 gap-1">
            <Settings2 className="size-4" />
            管理
          </Button>
        </DialogTrigger>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>品牌管理</DialogTitle>
            <DialogDescription>
              品牌只覆盖颜色；排版、圆角、阴影仍来自默认集。新建时从默认复制一份，改起来有参照。
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-2">
            <Input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="新品牌 id，如 acme"
              className="h-8"
            />
            <Button size="sm" className="h-8 gap-1" onClick={handleCreate}>
              <Plus className="size-4" />
              新建
            </Button>
          </div>

          <div className="space-y-2">
            {brandIds.length === 0 ? (
              <p className="text-muted-foreground text-sm">还没有品牌。上面的输入框新建一个试试。</p>
            ) : (
              brandIds.map((id) => (
                <div key={id} className="flex items-center gap-2">
                  <Input
                    defaultValue={id}
                    className="h-8 font-mono text-xs"
                    onBlur={(event) => handleRename(id, event.target.value)}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 gap-1 text-destructive"
                    onClick={() => handleDelete(id)}
                  >
                    <Trash2 className="size-4" />
                    删除
                  </Button>
                </div>
              ))
            )}
          </div>
          <div className="space-y-2 rounded-md border-[length:var(--border-width)] p-3">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <Sparkles className="size-3.5" />
                AI 推导品牌
              </p>
              <p className="text-muted-foreground mt-1 text-xs">
                从「{activeBrand ?? "默认"}」的颜色出发，按一句描述生成新品牌；只写本地品牌集。
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={aiId}
                onChange={(event) => setAiId(event.target.value)}
                placeholder="新品牌 id，如 acme-warm"
                className="h-8 sm:w-40"
              />
              <Input
                value={aiGoal}
                onChange={(event) => setAiGoal(event.target.value)}
                placeholder="目标，如「更暖的橙色」"
                className="h-8 flex-1"
              />
              <Button
                size="sm"
                className="h-8 gap-1"
                onClick={handleDerive}
                disabled={deriving}
              >
                {deriving ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Sparkles className="size-4" />
                )}
                {deriving ? "推导中" : "推导"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
