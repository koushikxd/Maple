"use client";

import { Label, Pie, PieChart } from "recharts";

import type { SeverityCounts } from "@/components/dashboard/types";
import { Section } from "@/components/shared/section";
import type { Severity } from "@/components/shared/tone";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { cn } from "@/lib/utils";

const SEVERITY: { key: Severity; label: string; color: string; dot: string }[] =
  [
    {
      key: "critical",
      label: "Critical",
      color: "var(--destructive)",
      dot: "bg-destructive",
    },
    { key: "high", label: "High", color: "var(--warning)", dot: "bg-warning" },
    { key: "medium", label: "Medium", color: "var(--info)", dot: "bg-info" },
    {
      key: "low",
      label: "Low",
      color: "var(--muted-foreground)",
      dot: "bg-muted-foreground",
    },
  ];

const chartConfig = {
  count: { label: "Findings" },
  critical: { label: "Critical", color: "var(--destructive)" },
  high: { label: "High", color: "var(--warning)" },
  medium: { label: "Medium", color: "var(--info)" },
  low: { label: "Low", color: "var(--muted-foreground)" },
} satisfies ChartConfig;

type SeverityDonutProps = {
  severity: SeverityCounts;
  className?: string;
};

export const SeverityDonut = ({ severity, className }: SeverityDonutProps) => {
  const total = SEVERITY.reduce((sum, s) => sum + severity[s.key], 0);
  const data = SEVERITY.filter((s) => severity[s.key] > 0).map((s) => ({
    severity: s.key,
    count: severity[s.key],
    fill: s.color,
  }));

  return (
    <Section
      bodyClassName="p-4"
      className={className}
      title="Open findings by severity"
    >
      {total > 0 ? (
        <div className="flex flex-col items-center gap-5">
          <ChartContainer
            className="aspect-square h-48 w-48 shrink-0"
            config={chartConfig}
          >
            <PieChart>
              <ChartTooltip
                content={<ChartTooltipContent hideLabel />}
                cursor={false}
              />
              <Pie
                data={data}
                dataKey="count"
                innerRadius={54}
                nameKey="severity"
                outerRadius={75}
                strokeWidth={4}
              >
                <Label
                  content={({ viewBox }) => {
                    if (viewBox && "cx" in viewBox && "cy" in viewBox) {
                      return (
                        <text
                          dominantBaseline="middle"
                          textAnchor="middle"
                          x={viewBox.cx}
                          y={viewBox.cy}
                        >
                          <tspan
                            className="fill-foreground font-bold text-3xl tabular-nums tracking-tight"
                            x={viewBox.cx}
                            y={viewBox.cy}
                          >
                            {total}
                          </tspan>
                          <tspan
                            className="fill-muted-foreground font-medium text-xs uppercase tracking-wider"
                            x={viewBox.cx}
                            y={(viewBox.cy || 0) + 24}
                          >
                            open
                          </tspan>
                        </text>
                      );
                    }
                  }}
                />
              </Pie>
            </PieChart>
          </ChartContainer>

          <div className="grid w-full grid-cols-2 gap-2">
            {SEVERITY.map((s) => {
              const count = severity[s.key];
              const pct = total > 0 ? Math.round((count / total) * 100) : 0;
              return (
                <div
                  className="flex items-center gap-2 rounded-lg border border-border/50 bg-muted/30 p-2 text-sm"
                  key={s.key}
                >
                  <span className={cn("size-2 shrink-0 rounded-full", s.dot)} />
                  <div className="flex min-w-0 flex-col">
                    <span className="text-muted-foreground text-xs">
                      {s.label}
                    </span>
                    <span className="font-mono font-semibold text-sm tabular-nums">
                      {count}{" "}
                      <span className="font-normal font-sans text-muted-foreground text-xs">
                        ({pct}%)
                      </span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex h-40 items-center justify-center text-muted-foreground text-sm">
          No open findings.
        </div>
      )}
    </Section>
  );
};
