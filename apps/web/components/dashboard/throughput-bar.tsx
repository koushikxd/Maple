"use client";

import { eachDayOfInterval, format, startOfDay, subDays } from "date-fns";
import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Rectangle,
  XAxis,
  YAxis,
} from "recharts";

import type { TrendPoint } from "@/components/dashboard/types";
import { Section } from "@/components/shared/section";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
} from "@/components/ui/chart";
import type { DashboardRange } from "@/lib/api";
import { formatCount } from "@/lib/format";

const chartConfig = {
  requests: { label: "Requests", color: "var(--chart-2)" },
} satisfies ChartConfig;

const LAYER_COLORS = [
  "hsl(142, 70%, 45%)",
  "hsl(217, 90%, 60%)",
  "hsl(35, 90%, 55%)",
  "hsl(270, 80%, 65%)",
  "hsl(340, 80%, 65%)",
];

interface TooltipMeta {
  name: string;
  runId: string;
  startedAt: number;
}

interface BarShapeProps {
  dataKey?: string;
  fill?: string;
  height?: number;
  payload?: Record<string, unknown>;
  width?: number;
  x?: number;
  y?: number;
}

const StackedBarShape = (props: BarShapeProps) => {
  const { payload, dataKey } = props;
  if (!(payload && dataKey)) return null;

  const activeKeys = Object.keys(payload)
    .filter(
      (key) =>
        key.startsWith("run_") &&
        !key.endsWith("_meta") &&
        (payload[key] as number) > 0
    )
    .sort((a, b) => {
      const idxA = Number.parseInt(a.split("_")[1] || "0", 10);
      const idxB = Number.parseInt(b.split("_")[1] || "0", 10);
      return idxA - idxB;
    });

  const isTop = activeKeys.at(-1) === dataKey;

  return (
    <Rectangle
      {...props}
      className="transition-all duration-200"
      radius={isTop ? [4, 4, 0, 0] : [0, 0, 0, 0]}
    />
  );
};

interface TooltipPayloadItem {
  color: string;
  dataKey: string;
  payload: Record<string, unknown>;
  value: number;
}

interface CustomTooltipProps {
  active?: boolean;
  hoveredBarKey?: string | null;
  label?: number;
  payload?: TooltipPayloadItem[];
}

const CustomTooltip = ({
  active,
  payload,
  label,
  hoveredBarKey,
}: CustomTooltipProps) => {
  if (!(active && payload) || payload.length === 0 || label === undefined) {
    return null;
  }

  let item = payload.find((x) => x.dataKey === hoveredBarKey);

  if (!item) {
    item = [...payload].reverse().find((x) => x.value > 0);
  }

  if (!item) return null;

  const runIndex = item.dataKey;
  const meta = item.payload[`${runIndex}_meta`] as TooltipMeta | undefined;
  if (!meta || item.value === undefined || item.value === 0) {
    return null;
  }

  const dateStr = format(new Date(label), "MMMM d, yyyy");

  return (
    <div className="min-w-[14rem] select-none rounded-xl border border-border/80 bg-background/95 p-3 text-xs shadow-xl backdrop-blur-md transition-all duration-150">
      <div className="mb-2 flex items-center justify-between gap-4 border-border/40 border-b pb-2 font-semibold text-muted-foreground/70">
        <span>{dateStr}</span>
        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground/80">
          {format(meta.startedAt, "HH:mm")}
        </span>
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div
            className="size-2.5 shrink-0 rounded-[3px]"
            style={{ backgroundColor: item.color }}
          />
          <span
            className="max-w-[180px] truncate font-semibold text-foreground"
            title={meta.name}
          >
            {meta.name}
          </span>
        </div>

        <div className="flex flex-col gap-0.5 rounded-lg border border-border/30 bg-muted/40 p-2">
          <span className="font-medium text-[10px] text-muted-foreground uppercase tracking-wider">
            Request Volume
          </span>
          <span className="font-bold font-mono text-foreground text-xl leading-none">
            {item.value.toLocaleString()}
            <span className="ml-1 font-normal text-muted-foreground text-xs">
              requests
            </span>
          </span>
        </div>
      </div>
    </div>
  );
};

export const ThroughputBar = ({
  trend,
  className,
  range = "30d",
}: {
  trend: readonly TrendPoint[];
  className?: string;
  range?: DashboardRange;
}) => {
  const [hoveredBarKey, setHoveredBarKey] = useState<string | null>(null);

  const now = new Date();
  let baseDays: Date[] = [];

  if (range === "7d") {
    baseDays = eachDayOfInterval({
      start: subDays(now, 6),
      end: now,
    }).map((d) => startOfDay(d));
  } else if (range === "30d") {
    baseDays = eachDayOfInterval({
      start: subDays(now, 29),
      end: now,
    }).map((d) => startOfDay(d));
  } else {
    const uniqueDays = new Set<string>();
    const days: Date[] = [];
    for (const point of trend) {
      const dateStr = format(point.startedAt, "yyyy-MM-dd");
      if (!uniqueDays.has(dateStr)) {
        uniqueDays.add(dateStr);
        days.push(startOfDay(new Date(point.startedAt)));
      }
    }
    baseDays = days.sort((a, b) => a.getTime() - b.getTime());
  }

  let maxLayers = 0;
  const data = baseDays.map((d) => {
    const dayStart = d.getTime();
    const dayEnd = dayStart + 86_400_000;
    const runsOnDay = trend
      .filter(
        (point) =>
          point.startedAt >= dayStart &&
          point.startedAt < dayEnd &&
          point.requestCount > 0
      )
      .sort((a, b) => a.startedAt - b.startedAt);

    if (runsOnDay.length > maxLayers) {
      maxLayers = runsOnDay.length;
    }

    const dataPoint: Record<string, unknown> = {
      t: dayStart,
    };

    runsOnDay.forEach((run, index) => {
      dataPoint[`run_${index}`] = run.requestCount;
      dataPoint[`run_${index}_meta`] = {
        name: run.name,
        startedAt: run.startedAt,
        runId: run.runId,
      };
    });

    return dataPoint;
  });

  const hasData = trend.some((point) => point.requestCount > 0);

  const barLayers = Array.from({ length: maxLayers }).map((_, index) => ({
    key: `run-layer-${index}`,
    dataKey: `run_${index}`,
    index,
  }));

  const legendItems = Array.from({ length: Math.min(maxLayers, 5) }).map(
    (_, index) => ({
      key: `legend-run-${index}`,
      color: LAYER_COLORS[index % LAYER_COLORS.length],
      label: `Run ${index + 1}`,
    })
  );

  return (
    <Section bodyClassName="p-4" className={className} title="Request volume">
      {hasData ? (
        <div className="flex flex-col">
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
                tickFormatter={(value: number) => format(value, "MMM d")}
                tickLine={false}
                tickMargin={8}
              />
              <YAxis
                axisLine={false}
                tickFormatter={(value: number) => formatCount(value)}
                tickLine={false}
                width={48}
              />
              <ChartTooltip
                content={<CustomTooltip hoveredBarKey={hoveredBarKey} />}
                cursor={{ fill: "currentColor", opacity: 0.04, radius: 4 }}
                shared={true}
              />
              {barLayers.map((layer) => (
                <Bar
                  dataKey={layer.dataKey}
                  fill={LAYER_COLORS[layer.index % LAYER_COLORS.length]}
                  key={layer.key}
                  maxBarSize={48}
                  onMouseEnter={() => setHoveredBarKey(layer.dataKey)}
                  onMouseLeave={() => setHoveredBarKey(null)}
                  opacity={
                    hoveredBarKey === null || layer.dataKey === hoveredBarKey
                      ? 1
                      : 0.35
                  }
                  shape={<StackedBarShape />}
                  stackId="a"
                />
              ))}
            </BarChart>
          </ChartContainer>

          <div className="mt-4 flex select-none flex-wrap items-center justify-center gap-x-6 gap-y-2 font-medium text-[11px] text-muted-foreground">
            {legendItems.map((item) => (
              <div className="flex items-center gap-1.5" key={item.key}>
                <div
                  className="size-2.5 shrink-0 rounded-[2px]"
                  style={{ backgroundColor: item.color }}
                />
                <span>{item.label}</span>
              </div>
            ))}
            {maxLayers > 5 && (
              <div className="flex items-center gap-1.5">
                <div
                  className="size-2.5 shrink-0 rounded-[2px]"
                  style={{ backgroundColor: "var(--muted)" }}
                />
                <span>+{maxLayers - 5} More Runs</span>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex h-56 items-center justify-center text-muted-foreground text-sm">
          No runs in this range.
        </div>
      )}
    </Section>
  );
};
