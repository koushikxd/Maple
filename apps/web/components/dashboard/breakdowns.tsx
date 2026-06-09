"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  XAxis,
  YAxis,
} from "recharts";

import {
  type BarItem,
  BarList,
  BreakdownEmpty,
} from "@/components/dashboard/bar-list";
import type {
  FindingsByType,
  FindingType,
  SourceCount,
  VerdictCounts,
} from "@/components/dashboard/types";
import { Section } from "@/components/shared/section";
import { verdictLabel } from "@/components/shared/tone";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { cn } from "@/lib/utils";

const VERDICT_COLOR = {
  passed: "var(--success)",
  failed: "var(--destructive)",
  inconclusive: "var(--warning)",
} as const;

export const VerdictMix = ({
  verdicts,
  className,
}: {
  verdicts: VerdictCounts;
  className?: string;
}) => {
  const total = verdicts.passed + verdicts.failed + verdicts.inconclusive;
  const items: BarItem[] = (["passed", "failed", "inconclusive"] as const).map(
    (key) => ({
      key,
      label: verdictLabel[key],
      value: verdicts[key],
      color: VERDICT_COLOR[key],
    })
  );

  return (
    <Section bodyClassName="p-5" className={className} title="Report verdicts">
      {total > 0 ? (
        <BarList items={items} segmented total={total} />
      ) : (
        <BreakdownEmpty message="No reports in this range." />
      )}
    </Section>
  );
};

const TYPE_LABEL: Record<FindingType, string> = {
  regression: "Regression",
  anomaly: "Anomaly",
  correlation: "Correlation",
  warning: "Warning",
  baseline: "Baseline",
  ingest: "Ingest",
};
const TYPE_ORDER: FindingType[] = [
  "regression",
  "anomaly",
  "correlation",
  "warning",
  "baseline",
  "ingest",
];

export const FindingsByTypePanel = ({
  byType,
  className,
}: {
  byType: FindingsByType;
  className?: string;
}) => {
  const total = TYPE_ORDER.reduce((sum, key) => sum + byType[key], 0);

  return (
    <Section
      bodyClassName="p-5"
      className={className}
      title="Open findings by type"
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {TYPE_ORDER.map((key) => {
          const count = byType[key] ?? 0;
          const pct = total > 0 ? Math.round((count / total) * 100) : 0;
          const active = count > 0;

          return (
            <div
              className={cn(
                "flex flex-col gap-1.5 rounded-lg border p-3.5 transition-all duration-300",
                active
                  ? "border-[var(--chart-1)]/20 bg-[var(--chart-1)]/[0.02]"
                  : "border-border/40 bg-muted/10 opacity-55"
              )}
              key={key}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[10px] text-muted-foreground uppercase tracking-wider">
                  {TYPE_LABEL[key]}
                </span>
                <span
                  className={cn(
                    "size-2 shrink-0 rounded-full",
                    active
                      ? "animate-pulse bg-[var(--chart-1)]"
                      : "bg-muted-foreground/30"
                  )}
                />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-bold font-mono text-2xl tabular-nums tracking-tight">
                  {count}
                </span>
                {active && (
                  <span className="font-mono text-muted-foreground text-xs">
                    ({pct}%)
                  </span>
                )}
              </div>
              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-[var(--chart-1)] transition-all duration-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
};

const SOURCE_THEME: Record<
  string,
  { label: string; color: string; dotColor: string }
> = {
  k6: {
    label: "k6",
    color: "#7C3AED",
    dotColor: "bg-[#7C3AED]",
  },
  prometheus: {
    label: "Prometheus",
    color: "#E6522C",
    dotColor: "bg-[#E6522C]",
  },
  jmeter: {
    label: "JMeter",
    color: "#D22128",
    dotColor: "bg-[#D22128]",
  },
  gatling: {
    label: "Gatling",
    color: "#FF6B6B",
    dotColor: "bg-[#FF6B6B]",
  },
  otlp: {
    label: "OTLP",
    color: "#3B82F6",
    dotColor: "bg-[#3B82F6]",
  },
};

export const SourceBars = ({
  sources,
  className,
}: {
  sources: readonly SourceCount[];
  className?: string;
}) => {
  const total = sources.reduce((sum, s) => sum + s.count, 0);
  const activeSources = [...sources]
    .filter((s) => s.count > 0)
    .sort((a, b) => b.count - a.count);

  const data = activeSources.map((s) => {
    const theme = SOURCE_THEME[s.source] ?? {
      label: s.source,
      color: "var(--chart-1)",
      dotColor: "bg-primary",
    };
    return {
      name: theme.label,
      count: s.count,
      fill: theme.color,
    };
  });

  const chartConfig = {
    count: { label: "Runs", color: "var(--chart-1)" },
  } satisfies ChartConfig;

  return (
    <Section
      bodyClassName="p-5 flex flex-col justify-center min-h-[12rem]"
      className={className}
      title="Test sources"
    >
      {total > 0 ? (
        <div className="flex flex-col gap-4">
          <ChartContainer className="h-40 w-full" config={chartConfig}>
            <BarChart
              data={data}
              layout="vertical"
              margin={{ top: 10, right: 35, bottom: 10, left: 0 }}
            >
              <CartesianGrid
                className="stroke-border/30"
                horizontal={false}
                strokeDasharray="3 3"
              />
              <XAxis hide type="number" />
              <YAxis
                axisLine={false}
                dataKey="name"
                hide
                tickLine={false}
                type="category"
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    formatter={(value, _name, item) => {
                      const pct =
                        total > 0
                          ? Math.round((Number(value) / total) * 100)
                          : 0;
                      return (
                        <div className="flex w-52 items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                "size-2 rounded-full",
                                SOURCE_THEME[
                                  String(item.payload.name).toLowerCase()
                                ]?.dotColor || "bg-primary"
                              )}
                            />
                            <span className="font-medium text-muted-foreground">
                              Active Runs
                            </span>
                          </div>
                          <span className="font-bold font-mono text-foreground tabular-nums">
                            {value}{" "}
                            <span className="font-normal text-[10px] text-muted-foreground">
                              ({pct}%)
                            </span>
                          </span>
                        </div>
                      );
                    }}
                    hideIndicator
                    labelFormatter={(label) => `Source: ${label}`}
                  />
                }
                cursor={false}
              />
              <Bar dataKey="count" maxBarSize={32} radius={6}>
                <LabelList
                  className="fill-white font-semibold text-[11px] uppercase tracking-wider"
                  dataKey="name"
                  offset={12}
                  position="insideLeft"
                />
                <LabelList
                  className="fill-foreground font-bold font-mono text-xs"
                  dataKey="count"
                  offset={12}
                  position="right"
                />
                {data.map((entry) => (
                  <Cell fill={entry.fill} key={entry.name} />
                ))}
              </Bar>
            </BarChart>
          </ChartContainer>
          <div className="border-border/40 border-t pt-3 text-[11px] text-muted-foreground leading-normal">
            Showing distribution of{" "}
            <span className="font-semibold text-foreground">
              {total} total runs
            </span>{" "}
            across active test runner sources.
          </div>
        </div>
      ) : (
        <BreakdownEmpty message="No runs in this range." />
      )}
    </Section>
  );
};
