"use client";

import { useState, useEffect } from "react";
import { formatShortDate, formatTime } from "@/utils/format-date";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { BarChart, Bar, XAxis, YAxis } from "recharts";
import { Skeleton } from "@/components/ui/skeleton";
import { getMyUsageStats, getMyUsageChartData } from "@/actions/ai-usage";
import {
  AI_USAGE_TIMEFRAMES,
  AI_USAGE_TIMEFRAME_LABELS,
  type AiUsageChartPoint,
  type AiUsageStats,
  type AiUsageTimeframe,
} from "@/lib/ai-usage-timeframes";

const chartConfig = {
  totalRequests: {
    label: "请求数",
    color: "var(--primary)",
  },
};

export function UsageStats() {
  const [timeframe, setTimeframe] = useState<AiUsageTimeframe>("7d");
  const [stats, setStats] = useState<AiUsageStats | null>(null);
  const [chartData, setChartData] = useState<AiUsageChartPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [statsData, chartDataResponse] = await Promise.all([
          getMyUsageStats(timeframe),
          getMyUsageChartData(timeframe),
        ]);
        setStats(statsData);
        setChartData(chartDataResponse);
      } catch (error) {
        console.error("获取用量数据失败：", error);
      } finally {
        setLoading(false);
      }
    };

    void fetchData();
  }, [timeframe]);

  const formatAxisLabel = (dateString: string, timeframe: AiUsageTimeframe) => {
    return timeframe === "1d" ? formatTime(dateString) : formatShortDate(dateString);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end">
        <Select
          value={timeframe}
          onValueChange={(value: AiUsageTimeframe) => setTimeframe(value)}
        >
          <SelectTrigger className="w-[160px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {AI_USAGE_TIMEFRAMES.map((value) => (
              <SelectItem key={value} value={value}>
                {AI_USAGE_TIMEFRAME_LABELS[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardHeader className="pb-4">
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-4 w-48" />
            </div>
          ) : (
            <div className="space-y-1">
              <div className="text-3xl font-bold tracking-tight">{stats?.requests || 0}</div>
              <p className="text-muted-foreground text-sm">
                {AI_USAGE_TIMEFRAME_LABELS[timeframe]}的请求数
              </p>
            </div>
          )}
        </CardHeader>
        <CardContent className="pt-0">
          {loading ? (
            <div className="space-y-3">
              <div className="flex justify-between">
                <Skeleton className="h-4 w-12" />
                <Skeleton className="h-4 w-12" />
                <Skeleton className="h-4 w-12" />
                <Skeleton className="h-4 w-12" />
              </div>
              <Skeleton className="h-[200px] w-full rounded-md" />
            </div>
          ) : chartData.length > 0 ? (
            <ChartContainer config={chartConfig} className="h-[200px] w-full">
              <BarChart data={chartData}>
                <XAxis
                  dataKey="date"
                  tickFormatter={(value) => formatAxisLabel(value, timeframe)}
                  axisLine={false}
                  tickLine={false}
                  className="text-xs"
                />
                <YAxis hide />
                <ChartTooltip
                  content={<ChartTooltipContent />}
                  labelFormatter={(value) => formatAxisLabel(String(value ?? ""), timeframe)}
                />
                <Bar
                  dataKey="totalRequests"
                  fill="var(--color-totalRequests)"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ChartContainer>
          ) : (
            <div className="flex h-[200px] items-center justify-center">
              <div className="text-center">
                <p className="text-muted-foreground text-sm">暂无用量数据</p>
                <p className="text-muted-foreground mt-1 text-xs">
                  发起几次 AI 请求后即可查看用量统计
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
