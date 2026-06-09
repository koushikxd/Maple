"use client";

import { TrendingDown, TrendingUp } from "lucide-react";
import { useId } from "react";
import { Area, AreaChart, ResponsiveContainer, YAxis } from "recharts";
import type {
  DashboardKpis,
  SeverityCounts,
  TrendPoint,
} from "@/components/dashboard/types";
import {
  type Severity,
  verdictLabel,
  verdictTone,
} from "@/components/shared/tone";
import { Badge } from "@/components/ui/badge";
import { formatCount, formatLatency, formatPct } from "@/lib/format";
import { cn } from "@/lib/utils";

const Delta = ({ pct }: { pct: number | undefined }) => {
  if (pct === undefined || !Number.isFinite(pct)) {
    return null;
  }
  const rising = pct >= 0;
  const Icon = rising ? TrendingUp : TrendingDown;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 font-medium font-mono text-xs tabular-nums",
        rising
          ? "text-emerald-500 dark:text-[#8fcd97]"
          : "text-red-500 dark:text-[#e28a8c]"
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      {Math.abs(pct).toFixed(1)}%
    </span>
  );
};

const Sparkline = ({
  values,
  color = "var(--chart-1)",
}: {
  values: number[];
  color?: string;
}) => {
  const id = useId().replace(/:/g, "");
  if (values.length < 2) {
    return <div className="h-9 w-24" />;
  }
  const data = values.map((v, i) => ({ i, v }));
  return (
    <div className="h-9 w-24 shrink-0 transition-opacity duration-300 group-hover:opacity-90">
      <ResponsiveContainer height="100%" width="100%">
        <AreaChart
          data={data}
          margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
        >
          <defs>
            <linearGradient id={`spark-${id}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.25} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <YAxis domain={["dataMin", "dataMax"]} hide />
          <Area
            dataKey="v"
            dot={false}
            fill={`url(#spark-${id})`}
            isAnimationActive={false}
            stroke={color}
            strokeWidth={1.5}
            type="monotone"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

const Card = ({
  label,
  children,
  extra,
}: {
  label: string;
  children: React.ReactNode;
  extra?: React.ReactNode;
}) => (
  <div className="group relative flex flex-col justify-between gap-4 rounded-xl border border-border/40 bg-card p-4 transition-all duration-300 hover:border-border hover:shadow-[0_8px_30px_rgba(0,0,0,0.02)] dark:hover:shadow-[0_8px_30px_rgba(0,0,0,0.15)]">
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono font-semibold text-[10px] text-muted-foreground/80 uppercase tracking-wider">
          {label}
        </p>
        {extra}
      </div>
      {children}
    </div>
  </div>
);

const MetricCard = ({
  label,
  value,
  pct,
  spark,
  color,
}: {
  label: string;
  value: string;
  pct: number | undefined;
  spark: number[];
  color?: string;
}) => {
  const isErrorRateZero =
    label.toLowerCase() === "error rate" && Number.parseFloat(value) === 0;

  const extra = isErrorRateZero ? (
    <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-[10px] text-emerald-500 uppercase tracking-wider dark:text-[#8fcd97]">
      <span className="relative flex size-1.5 shrink-0">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 dark:bg-[#8fcd97]/75" />
        <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500 dark:bg-[#8fcd97]" />
      </span>
      Healthy
    </span>
  ) : (
    <Delta pct={pct} />
  );

  return (
    <Card extra={extra} label={label}>
      <div className="flex items-end justify-between gap-2">
        <div className="font-bold text-2xl text-foreground tabular-nums leading-none tracking-tight">
          {value}
        </div>
        <Sparkline color={color} values={spark} />
      </div>
    </Card>
  );
};

const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "low"];
const severityDot: Record<Severity, string> = {
  critical: "bg-red-500 dark:bg-[#e28a8c]",
  high: "bg-amber-500 dark:bg-[#d6a78f]",
  medium: "bg-blue-500 dark:bg-[#8fb0d7]",
  low: "bg-slate-400 dark:bg-slate-500",
};

type KpiCardsProps = {
  kpis: DashboardKpis;
  severity: SeverityCounts;
  trend: readonly TrendPoint[];
};

export const KpiCards = ({ kpis, severity, trend }: KpiCardsProps) => {
  const p95Series = trend.map((t) => t.p95 ?? 0);
  const errorSeries = trend.map((t) => t.errorRate * 100);

  const verdictValue = (() => {
    if (kpis.verdict) {
      return (
        <Badge className="text-sm" variant={verdictTone[kpis.verdict]}>
          {verdictLabel[kpis.verdict]}
        </Badge>
      );
    }
    if (kpis.reportStatus === "generating") {
      return (
        <span className="text-base text-muted-foreground">Generating…</span>
      );
    }
    return <span className="text-base text-muted-foreground">—</span>;
  })();

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Card label="Latest verdict">
        <div className="flex min-h-9 items-center">{verdictValue}</div>
      </Card>

      <MetricCard
        label="p95 latency"
        pct={kpis.p95.deltaPct}
        spark={p95Series}
        value={formatLatency(kpis.p95.value)}
      />

      <MetricCard
        color={
          kpis.errorRate.value === 0 ? "var(--success)" : "var(--destructive)"
        }
        label="Error rate"
        pct={kpis.errorRate.deltaPct}
        spark={errorSeries}
        value={formatPct(kpis.errorRate.value)}
      />

      <Card label="Open findings">
        <div className="flex items-center justify-between gap-2">
          <div className="font-bold text-3xl text-foreground tabular-nums leading-none tracking-tight">
            {formatCount(kpis.openFindings)}
          </div>
          <div className="flex flex-col gap-1.5">
            {SEVERITY_ORDER.filter((s) => severity[s] > 0).map((s) => (
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 font-mono font-semibold text-[10px] uppercase tabular-nums tracking-wider",
                  s === "critical" &&
                    "border-red-500/10 bg-red-50 text-red-600 dark:border-red-500/10 dark:bg-red-950/40 dark:text-[#e28a8c]",
                  s === "high" &&
                    "border-amber-500/10 bg-amber-50 text-amber-600 dark:border-amber-500/10 dark:bg-amber-950/40 dark:text-[#d6a78f]",
                  s === "medium" &&
                    "border-blue-500/10 bg-blue-50 text-blue-600 dark:border-blue-500/10 dark:bg-blue-950/40 dark:text-[#8fb0d7]",
                  s === "low" &&
                    "border-slate-500/10 bg-slate-50 text-slate-600 dark:border-slate-500/10 dark:bg-slate-950/40 dark:text-slate-400"
                )}
                key={s}
              >
                <span
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    severityDot[s]
                  )}
                />
                <span>
                  {severity[s]} {s}
                </span>
              </span>
            ))}
            {kpis.openFindings === 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/10 bg-emerald-50 px-1.5 py-0.5 font-mono font-semibold text-[10px] text-emerald-600 uppercase tracking-wider dark:border-emerald-500/10 dark:bg-emerald-950/30 dark:text-[#8fcd97]">
                <span className="size-1.5 rounded-full bg-emerald-500 dark:bg-[#8fcd97]" />
                All Clear
              </span>
            ) : null}
          </div>
        </div>
      </Card>
    </div>
  );
};
