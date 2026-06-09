"use client";

import { format } from "date-fns";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import type { TrendPoint } from "@/components/dashboard/types";
import { Section } from "@/components/shared/section";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { formatCount } from "@/lib/format";

const chartConfig = {
  requests: { label: "Requests", color: "var(--chart-2)" },
} satisfies ChartConfig;

export const ThroughputBar = ({
  trend,
  className,
}: {
  trend: readonly TrendPoint[];
  className?: string;
}) => {
  const data = trend
    .filter((point) => point.requestCount > 0)
    .map((point) => ({
      t: point.startedAt,
      name: point.name,
      requests: point.requestCount,
    }));

  return (
    <Section bodyClassName="p-4" className={className} title="Request volume">
      {trend.length > 0 ? (
        <ChartContainer
          className="aspect-auto h-56 w-full"
          config={chartConfig}
        >
          <BarChart
            accessibilityLayer
            data={data}
            margin={{ top: 8, right: 12, bottom: 0, left: 4 }}
          >
            <CartesianGrid vertical={false} />
            <XAxis
              axisLine={false}
              dataKey="t"
              minTickGap={32}
              tickFormatter={(value) => format(value, "MMM d")}
              tickLine={false}
              tickMargin={8}
            />
            <YAxis
              axisLine={false}
              tickFormatter={(value) => formatCount(value)}
              tickLine={false}
              width={48}
            />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  labelClassName="max-w-[240px] sm:max-w-xs truncate font-semibold"
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload
                      ? `${payload[0].payload.name} · ${format(payload[0].payload.t, "MMM d, HH:mm")}`
                      : ""
                  }
                />
              }
              cursor={false}
            />
            <Bar
              dataKey="requests"
              fill="var(--color-requests)"
              maxBarSize={32}
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ChartContainer>
      ) : (
        <div className="flex h-56 items-center justify-center text-muted-foreground text-sm">
          No runs in this range.
        </div>
      )}
    </Section>
  );
};
