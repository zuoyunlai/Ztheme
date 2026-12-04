"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { COMMON_LICENSES } from "@/utils/license-id";

/**
 * 发布时的来源/许可两栏（内置预设台账的社区版）。
 *
 * 设计取舍：
 * - 来源可空、许可默认「授权不明」——发布不被阻断，但必须表态；
 * - 不做「必填校验」的强提示，因为多数人会去填 `unknown`，那也是有信息量的答案；
 * - 文案跟随周边对话框（本仓 settings/action-bar 的对话框目前是中文硬编码）。
 */
export type AttributionValue = { sourceUrl: string; license: string };

export const EMPTY_ATTRIBUTION: AttributionValue = { sourceUrl: "", license: "unknown" };

export function AttributionFields({
  value,
  onChange,
  disabled,
}: {
  value: AttributionValue;
  onChange: (next: AttributionValue) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="community-theme-source">来源链接（可选）</Label>
        <Input
          id="community-theme-source"
          placeholder="https://…"
          value={value.sourceUrl}
          onChange={(event) => onChange({ ...value, sourceUrl: event.target.value })}
          disabled={disabled}
        />
        <p className="text-muted-foreground text-xs">
          配色参考了谁的公开色板？留空表示没有可引用的来源。
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="community-theme-license">许可</Label>
        <Select
          value={value.license}
          onValueChange={(license) => onChange({ ...value, license })}
          disabled={disabled}
        >
          <SelectTrigger id="community-theme-license" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {COMMON_LICENSES.map((license) => (
              <SelectItem key={license} value={license}>
                {license === "unknown" ? "授权不明（unknown）" : license === "nonfree" ? "不允许再分发（nonfree）" : license}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-muted-foreground text-xs">
          不确定就选「授权不明」——如实标注比留空更有用，社区页会原样显示。
        </p>
      </div>
    </div>
  );
}
