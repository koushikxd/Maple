"use client";

import { format } from "date-fns";
import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";

import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";

type SeriesPoint = { t: number; v: number };
type SeriesChunk = { points: readonly SeriesPoint[] };

type TrendChartProps = {
  series: readonly SeriesChunk[];
  unit: string;
  label?: string;
};

const CHART_CONFIG = {
  value: {
    label: "Latency",
    theme: {
      light: "var(--chart-1)",
      dark: "var(--chart-1)",
    },
  },
} satisfies ChartConfig;

export const TrendChart = ({
  label = "Latency",
  series,
  unit,
}: TrendChartProps) => {
  const data = useMemo(
    () =>
      [
        ...series
          .flatMap((chunk) => chunk.points)
          .map((point) => ({ t: point.t, value: point.v })),
      ].sort((a, b) => a.t - b.t),
    [series]
  );

  return (
    <ChartContainer className="h-56 w-full" config={CHART_CONFIG}>
      <LineChart data={data} margin={{ left: 8, right: 8, top: 8, bottom: 8 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis
          axisLine={false}
          dataKey="t"
          minTickGap={32}
          tickFormatter={(value: number) => format(value, "HH:mm")}
          tickLine={false}
        />
        <YAxis
          axisLine={false}
          tickFormatter={(value: number) => `${value}${unit ? ` ${unit}` : ""}`}
          tickLine={false}
          width={56}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(label) =>
                typeof label === "number"
                  ? format(label, "MMM d HH:mm:ss")
                  : String(label)
              }
            />
          }
        />
        <Line
          dataKey="value"
          dot={false}
          name={label}
          stroke="var(--color-value)"
          strokeWidth={2}
          type="monotone"
        />
      </LineChart>
    </ChartContainer>
  );
};
