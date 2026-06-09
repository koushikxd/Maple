"use client";

import {
  Activity,
  AlertTriangle,
  Database,
  GitBranch,
  Target,
  TrendingDown,
} from "lucide-react";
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
import { SourceIcon } from "@/components/icons/sources";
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
    <Section
      bodyClassName="p-5 pt-2"
      className={className}
      title="Report verdicts"
    >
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

const TYPE_ICON: Record<
  FindingType,
  React.ComponentType<{ className?: string }>
> = {
  regression: TrendingDown,
  anomaly: Activity,
  correlation: GitBranch,
  warning: AlertTriangle,
  baseline: Target,
  ingest: Database,
};

const TYPE_ORDER: FindingType[] = [
  "regression",
  "anomaly",
  "correlation",
  "warning",
  "baseline",
  "ingest",
];

const getCardStyles = (active: boolean, pct: number) => {
  if (!active) {
    return {
      border: "border-border/70 bg-muted/5 opacity-80 hover:border-border/90",
      text: "text-muted-foreground/60",
      progressBg: "bg-border/50 dark:bg-border/30",
      progressBar: "bg-muted-foreground/15",
    };
  }

  // Active styles: Threshold-based (>= 80 green, >= 45 yellow, remaining red)
  if (pct >= 80) {
    return {
      border:
        "border-[var(--success)]/50 bg-[var(--success)]/[0.02] shadow-[0_2px_8px_-3px_rgba(34,197,94,0.08)] hover:border-[var(--success)]/70 hover:bg-[var(--success)]/[0.04]",
      text: "text-[var(--success)]",
      progressBg: "bg-[var(--success)]/10 dark:bg-[var(--success)]/20",
      progressBar: "bg-[var(--success)]",
    };
  }

  if (pct >= 45) {
    return {
      border:
        "border-[var(--warning)]/50 bg-[var(--warning)]/[0.02] shadow-[0_2px_8px_-3px_rgba(234,179,8,0.08)] hover:border-[var(--warning)]/70 hover:bg-[var(--warning)]/[0.04]",
      text: "text-[var(--warning)]",
      progressBg: "bg-[var(--warning)]/15 dark:bg-[var(--warning)]/25",
      progressBar: "bg-[var(--warning)]",
    };
  }

  return {
    border:
      "border-[var(--destructive)]/50 bg-[var(--destructive)]/[0.02] shadow-[0_2px_8px_-3px_rgba(239,68,68,0.08)] hover:border-[var(--destructive)]/70 hover:bg-[var(--destructive)]/[0.04]",
    text: "text-[var(--destructive)]",
    progressBg: "bg-[var(--destructive)]/10 dark:bg-[var(--destructive)]/20",
    progressBar: "bg-[var(--destructive)]",
  };
};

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
          const Icon = TYPE_ICON[key];
          const styles = getCardStyles(active, pct);

          return (
            <div
              className={cn(
                "flex flex-col gap-1.5 rounded-lg border p-3.5 transition-all duration-300",
                styles.border
              )}
              key={key}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium text-[10px] text-muted-foreground uppercase tracking-wider">
                  {TYPE_LABEL[key]}
                </span>
                <Icon
                  className={cn(
                    "size-3.5 shrink-0 transition-colors duration-300",
                    styles.text
                  )}
                />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-pixel text-2xl">{count}</span>
                {active && (
                  <span className="text-muted-foreground text-xs">
                    ({pct}%)
                  </span>
                )}
              </div>
              <div
                className={cn(
                  "mt-1.5 h-1.5 w-full overflow-hidden rounded-full transition-colors duration-500",
                  styles.progressBg
                )}
              >
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-500",
                    styles.progressBar
                  )}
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

// Sources with a brand logo; others (otlp) fall back to a colored dot.
const SOURCE_ICONS_SET = new Set(["k6", "prometheus", "jmeter", "gatling"]);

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
      source: s.source,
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
                      const source = String(item.payload.source);
                      return (
                        <div className="flex w-52 items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-2">
                            {SOURCE_ICONS_SET.has(source) ? (
                              <SourceIcon
                                className="size-3 shrink-0 text-foreground"
                                source={source}
                              />
                            ) : (
                              <span
                                className={cn(
                                  "size-2 rounded-full",
                                  SOURCE_THEME[source]?.dotColor || "bg-primary"
                                )}
                              />
                            )}
                            <span className="font-medium text-muted-foreground">
                              Active Runs
                            </span>
                          </div>
                          <span className="font-pixel text-foreground">
                            {value}{" "}
                            <span className="font-normal font-sans text-[10px] text-muted-foreground">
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
                  className="fill-foreground font-pixel text-xs"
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
