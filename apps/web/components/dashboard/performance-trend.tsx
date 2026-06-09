"use client";

import { format } from "date-fns";
import { useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";

import type { TrendPoint } from "@/components/dashboard/types";
import { Section } from "@/components/shared/section";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatCount, formatLatency, formatPct } from "@/lib/format";

type MetricKey = "latency" | "throughput" | "error";

const METRICS: Record<
  MetricKey,
  { label: string; short: string; format: (value: number) => string }
> = {
  latency: {
    label: "p95 latency",
    short: "Latency",
    format: (v) => formatLatency(v),
  },
  throughput: {
    label: "Requests",
    short: "Throughput",
    format: (v) => formatCount(v),
  },
  error: {
    label: "Error rate",
    short: "Errors",
    format: (v) => formatPct(v / 100),
  },
};

const valueFor = (point: TrendPoint, metric: MetricKey): number | null => {
  if (metric === "latency") {
    return point.p95 ?? null;
  }
  if (metric === "throughput") {
    return point.requestCount;
  }
  return point.errorRate * 100;
};

type PerformanceTrendProps = {
  trend: readonly TrendPoint[];
  className?: string;
};

export const PerformanceTrend = ({
  trend,
  className,
}: PerformanceTrendProps) => {
  const [metric, setMetric] = useState<MetricKey>("latency");
  const active = METRICS[metric];

  const data = trend.map((point) => ({
    t: point.startedAt,
    name: point.name,
    value: valueFor(point, metric),
  }));

  const { showTime, onlyOneDay } = (() => {
    if (data.length === 0) return { showTime: false, onlyOneDay: false };
    const formattedDates = data.map((d) => format(d.t, "MMM d"));
    const uniqueDates = new Set(formattedDates);
    return {
      showTime: uniqueDates.size < data.length,
      onlyOneDay: uniqueDates.size === 1,
    };
  })();

  const formatTick = (value: number) => {
    if (onlyOneDay) {
      return format(value, "HH:mm");
    }
    if (showTime) {
      return format(value, "MMM d, HH:mm");
    }
    return format(value, "MMM d");
  };

  const chartConfig = {
    value: { label: active.label, color: "var(--chart-1)" },
  } satisfies ChartConfig;

  const toggle = (
    <ToggleGroup
      onValueChange={(next) => next && setMetric(next as MetricKey)}
      size="sm"
      spacing={0}
      type="single"
      value={metric}
      variant="outline"
    >
      {(Object.keys(METRICS) as MetricKey[]).map((key) => (
        <ToggleGroupItem className="px-2.5 text-xs" key={key} value={key}>
          {METRICS[key].short}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );

  return (
    <Section
      actions={trend.length > 0 ? toggle : null}
      bodyClassName="p-4"
      className={className}
      title="Performance trend"
    >
      {trend.length > 0 ? (
        <ChartContainer
          className="aspect-auto h-64 w-full"
          config={chartConfig}
        >
          <AreaChart
            accessibilityLayer
            data={data}
            margin={{ top: 8, right: 12, bottom: 0, left: 4 }}
          >
            <CartesianGrid vertical={false} />
            <XAxis
              axisLine={false}
              dataKey="t"
              minTickGap={32}
              tickFormatter={formatTick}
              tickLine={false}
              tickMargin={8}
            />
            <YAxis
              axisLine={false}
              tickFormatter={(value) => active.format(value)}
              tickLine={false}
              width={48}
            />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  formatter={(value) => (
                    <div className="flex w-full justify-between gap-3">
                      <span className="text-muted-foreground">
                        {active.label}
                      </span>
                      <span className="font-medium font-mono tabular-nums">
                        {active.format(Number(value))}
                      </span>
                    </div>
                  )}
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload
                      ? `${payload[0].payload.name} · ${format(payload[0].payload.t, "MMM d, HH:mm")}`
                      : ""
                  }
                />
              }
              cursor={false}
            />
            <defs>
              <linearGradient id="fillTrend" x1="0" x2="0" y1="0" y2="1">
                <stop
                  offset="5%"
                  stopColor="var(--color-value)"
                  stopOpacity={0.3}
                />
                <stop
                  offset="95%"
                  stopColor="var(--color-value)"
                  stopOpacity={0.04}
                />
              </linearGradient>
            </defs>
            <Area
              connectNulls
              dataKey="value"
              fill="url(#fillTrend)"
              stroke="var(--color-value)"
              strokeWidth={2}
              type="monotone"
            />
          </AreaChart>
        </ChartContainer>
      ) : (
        <div className="flex h-64 items-center justify-center text-muted-foreground text-sm">
          No runs in this range.
        </div>
      )}
    </Section>
  );
};
