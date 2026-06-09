"use client";

import type { Id } from "@workspace/api/model";
import { ArrowRightIcon, CalendarIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import {
  FindingsByTypePanel,
  SourceBars,
  VerdictMix,
} from "@/components/dashboard/breakdowns";
import { FindingsList } from "@/components/dashboard/findings";
import { KpiCards } from "@/components/dashboard/kpi-cards";
import { PerformanceTrend } from "@/components/dashboard/performance-trend";
import { RangeToggle } from "@/components/dashboard/range-toggle";
import { ReportCard } from "@/components/dashboard/report-card";
import { RunsTable } from "@/components/dashboard/runs";
import { ThroughputBar } from "@/components/dashboard/throughput-bar";
import { FindingsEmpty } from "@/components/empty/findings";
import { ReportsEmpty } from "@/components/empty/reports";
import { RunsEmpty } from "@/components/empty/runs";
import { SourceIcon } from "@/components/icons/sources";
import { Section } from "@/components/shared/section";
import { Skeleton } from "@/components/ui/skeleton";
import { UploadCard } from "@/components/upload/card";
import { type DashboardRange, useDashboard } from "@/lib/api";
import { SeverityDonut } from "./severity-donut";

const ViewAll = ({ href }: { href: string }) => (
  <Link
    className="flex items-center gap-1.5 font-medium text-muted-foreground text-sm transition-colors hover:text-foreground"
    href={href}
  >
    View all
    <ArrowRightIcon aria-hidden className="size-3.5" />
  </Link>
);

const SUPPORTED_SOURCES = ["k6", "jmeter", "gatling", "prometheus"];

const steps = [
  {
    n: "01",
    title: "Parse artifact",
    body: "Runs, metrics, and time-series extracted from your k6 result file.",
  },
  {
    n: "02",
    title: "Detect regressions",
    body: "p95 latency, throughput, and error rate compared against baselines. Anomalies flagged automatically.",
  },
  {
    n: "03",
    title: "Review findings",
    body: "Ranked findings with evidence citations and AI-written recommendations — ready in seconds.",
  },
];

const FirstRun = () => (
  <section className="flex min-h-full w-full items-center justify-center">
    <div className="flex w-full max-w-4xl items-center gap-20 py-12">
      <div className="flex min-w-0 flex-1 flex-col gap-10">
        <div className="space-y-3">
          <h1 className="font-semibold text-3xl tracking-tight">
            Start your first
            <br />
            analysis
          </h1>
          <p className="max-w-xs text-muted-foreground text-sm leading-relaxed">
            Upload a performance artifact. Cruize parses the result, detects
            regressions, and writes an actionable report.
          </p>
        </div>

        <div className="space-y-6">
          <p className="font-medium text-[10px] text-muted-foreground/30 uppercase tracking-widest">
            How it works
          </p>
          <div className="space-y-5">
            {steps.map(({ n, title, body }) => (
              <div className="flex items-start gap-4" key={n}>
                <span className="mt-0.5 w-5 shrink-0 text-[10px] text-muted-foreground/30">
                  {n}
                </span>
                <div className="space-y-0.5">
                  <p className="font-medium text-sm leading-5">{title}</p>
                  <p className="text-muted-foreground text-xs leading-relaxed">
                    {body}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-4 border-border/40 border-t pt-6">
          <span className="font-medium text-[10px] text-muted-foreground/30 uppercase tracking-widest">
            Works with
          </span>
          <div className="flex items-center gap-3 text-muted-foreground/50">
            {SUPPORTED_SOURCES.map((source) => (
              <SourceIcon className="size-4" key={source} source={source} />
            ))}
          </div>
        </div>
      </div>

      <div className="w-full max-w-md shrink-0">
        <UploadCard />
      </div>
    </div>
  </section>
);

const DashboardSkeleton = () => (
  <div className="mx-auto w-full max-w-6xl space-y-6">
    <Skeleton className="h-10 w-48" />
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Array.from({ length: 4 }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder
        <Skeleton className="h-24 rounded-xl" key={i} />
      ))}
    </div>
    <div className="grid gap-4 lg:grid-cols-5">
      <Skeleton className="h-80 rounded-xl lg:col-span-3" />
      <Skeleton className="h-80 rounded-xl lg:col-span-2" />
    </div>
  </div>
);

export const Overview = ({
  projectId,
}: {
  projectId: Id<"projects"> | undefined;
}) => {
  const [range, setRange] = useState<DashboardRange>("30d");
  const data = useDashboard(projectId, range);

  if (data === undefined) {
    return <DashboardSkeleton />;
  }

  if (!data.hasRuns) {
    return <FirstRun />;
  }

  const {
    kpis,
    severity,
    trend,
    verdicts,
    findingsByType,
    sources,
    runs,
    findings,
    reports,
  } = data;

  const uniqueTrend = (() => {
    const seen = new Set<number>();
    return trend.filter((point) => {
      if (seen.has(point.startedAt)) {
        return false;
      }
      seen.add(point.startedAt);
      return true;
    });
  })();

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-6">
      <div className="flex items-end justify-between gap-4">
        <h1 className="font-semibold text-2xl tracking-tight">
          {data.project.name}
        </h1>
        <div className="flex items-center gap-2">
          <CalendarIcon className="size-4 shrink-0 text-muted-foreground" />
          <RangeToggle onChange={setRange} value={range} />
        </div>
      </div>

      <KpiCards kpis={kpis} severity={severity} trend={uniqueTrend} />

      <div className="grid gap-4 lg:grid-cols-5">
        <PerformanceTrend className="lg:col-span-3" trend={uniqueTrend} />
        <VerdictMix className="lg:col-span-2" verdicts={verdicts} />
      </div>

      <Section
        actions={runs.length > 0 ? <ViewAll href="/runs" /> : null}
        bodyClassName="flex min-h-0 flex-1 flex-col p-0"
        className="flex min-h-[20rem] flex-col"
        title="Recent runs"
      >
        {runs.length > 0 ? (
          <div className="px-2 pb-1">
            <RunsTable runs={runs} />
          </div>
        ) : (
          <div className="flex flex-1 p-3">
            <RunsEmpty />
          </div>
        )}
      </Section>

      <div className="grid gap-4 lg:grid-cols-5">
        <SeverityDonut className="lg:col-span-2" severity={severity} />
        <FindingsByTypePanel
          byType={findingsByType}
          className="lg:col-span-3"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <ThroughputBar className="lg:col-span-3" range={range} trend={trend} />
        <SourceBars className="lg:col-span-2" sources={sources} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section
          actions={findings.length > 0 ? <ViewAll href="/findings" /> : null}
          bodyClassName="flex min-h-0 flex-1 flex-col p-5 pt-0"
          className="flex min-h-[20rem] flex-col"
          title="Open findings"
        >
          {findings.length > 0 ? (
            <FindingsList findings={findings} />
          ) : (
            <FindingsEmpty />
          )}
        </Section>

        <Section
          actions={reports.length > 0 ? <ViewAll href="/reports" /> : null}
          bodyClassName="flex min-h-0 flex-1 flex-col p-5 pt-0"
          className="flex min-h-[20rem] flex-col"
          title="Recent reports"
        >
          {reports.length > 0 ? (
            <div className="space-y-2">
              {reports.map((report) => (
                <ReportCard key={report._id} report={report} />
              ))}
            </div>
          ) : (
            <ReportsEmpty />
          )}
        </Section>
      </div>
    </div>
  );
};
