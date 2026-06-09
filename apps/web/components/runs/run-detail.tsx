"use client";

import type { Id } from "@workspace/api/model";
import { UploadIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { TrendChart } from "@/components/dashboard/trend";
import { SourceIcon } from "@/components/icons/sources";
import { GenerateReportButton } from "@/components/runs/generate-report";
import { DeleteDialog } from "@/components/shared/delete";
import { Section } from "@/components/shared/section";
import { type RunStatus, runStatusTone } from "@/components/shared/tone";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { UploadDialog } from "@/components/upload/dialog";
import { useDeleteRun, useRecentRuns, useRun, useRunSeries } from "@/lib/api";
import {
  formatCount,
  formatDuration,
  formatInfra,
  formatLatency,
  formatPct,
  formatRate,
} from "@/lib/format";

type RunDoc = {
  _id: Id<"runs">;
  projectId: Id<"projects">;
  name: string;
  source: string;
  status: RunStatus;
  startedAt: number;
  endedAt: number;
  summary: {
    durationMs: number;
    requestCount: number;
    errorRate: number;
    p95?: number;
  };
};

type Metric = {
  _id: Id<"metrics">;
  name: string;
  kind: "latency" | "throughput" | "errorRate" | "infra";
};

type InfraMetric = Metric & {
  kind: "infra";
  unit: "percent" | "bytes" | "count";
  labels: { service?: string; host?: string };
  stats: { mean: number; max?: number };
};

const isInfra = (metric: Metric): metric is InfraMetric =>
  metric.kind === "infra";

const Stat = ({ label, value }: { label: string; value: string }) => (
  <div className="space-y-1">
    <p className="font-medium font-mono text-[10px] text-muted-foreground uppercase tracking-widest">
      {label}
    </p>
    <p className="font-semibold text-lg tabular-nums">{value}</p>
  </div>
);

const MetricTrendBody = ({
  metric,
  series,
}: {
  metric: Metric;
  series: ReturnType<typeof useRunSeries>;
}) => {
  if (series === undefined) {
    return <Skeleton className="h-56 w-full rounded-lg" />;
  }
  if (series.length === 0) {
    return (
      <p className="py-8 text-center text-muted-foreground text-sm">
        No time-series captured for this metric.
      </p>
    );
  }
  return <TrendChart label={metric.name} series={series} unit="ms" />;
};

const MetricTrend = ({ metric }: { metric: Metric }) => {
  const series = useRunSeries({ metricId: metric._id, kind: "latency" });

  return (
    <Section title={metric.name}>
      <MetricTrendBody metric={metric} series={series} />
    </Section>
  );
};

const InfraMetrics = ({ metrics }: { metrics: readonly InfraMetric[] }) => (
  <Section title={`Prometheus metrics (${metrics.length})`}>
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Metric</TableHead>
          <TableHead className="text-right">Mean</TableHead>
          <TableHead className="text-right">Max</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {metrics.map((metric) => (
          <TableRow key={metric._id}>
            <TableCell className="font-mono text-xs">
              {metric.name}
              {metric.labels.service ? (
                <span className="ml-2 text-muted-foreground">
                  {metric.labels.service}
                </span>
              ) : null}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatInfra(metric.stats.mean, metric.unit)}
            </TableCell>
            <TableCell className="text-right text-muted-foreground tabular-nums">
              {formatInfra(metric.stats.max, metric.unit)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </Section>
);

const NoComparisonHint = () => (
  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed px-5 py-4">
    <p className="min-w-0 text-muted-foreground text-sm">
      This is the only run so far. Add another to compare against it and
      generate a report.
    </p>
    <UploadDialog
      trigger={
        <Button size="sm" variant="outline">
          <UploadIcon aria-hidden className="text-success" />
          Add run
        </Button>
      }
    />
  </div>
);

const RunDetailView = ({
  run,
  metrics,
}: {
  run: RunDoc;
  metrics: readonly Metric[];
}) => {
  const router = useRouter();
  const deleteRun = useDeleteRun();
  const runs = useRecentRuns(run.projectId);
  const latencyMetrics = metrics.filter((metric) => metric.kind === "latency");
  const infraMetrics = metrics.filter(isInfra);
  const { durationMs, requestCount, errorRate, p95 } = run.summary;
  const rps = durationMs > 0 ? (requestCount / durationMs) * 1000 : undefined;

  // Ready runs older than this one are valid baseline candidates. With none,
  // there's nothing to compare against yet: the button self-disables and we
  // show an inline hint explaining why (the worker + Convex both reject an
  // empty baseline set).
  const hasCandidates = (runs ?? []).some(
    (candidate) =>
      candidate._id !== run._id &&
      candidate.status === "ready" &&
      candidate.startedAt < run.startedAt
  );

  const onDelete = async () => {
    await deleteRun({ runId: run._id });
    router.push("/runs");
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <p className="flex items-center gap-1.5 font-medium font-mono text-[10px] text-muted-foreground uppercase tracking-widest">
            Run ·
            <SourceIcon className="size-3" source={run.source} />
            {run.source}
          </p>
          <div className="flex items-center gap-3">
            <h1 className="truncate font-semibold text-2xl tracking-tight">
              {run.name}
            </h1>
            <Badge variant={runStatusTone[run.status]}>{run.status}</Badge>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <GenerateReportButton
            projectId={run.projectId}
            run={run}
            runs={runs ?? []}
          />
          <DeleteDialog
            description="Deleting this run removes the run, metrics, series, reports, findings, and traces. This cannot be undone."
            label={`Delete ${run.name}`}
            onDelete={onDelete}
            success="Run deleted"
            title="Delete run?"
          />
        </div>
      </div>

      {hasCandidates ? null : <NoComparisonHint />}

      <Section title="Summary">
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Stat label="p95 latency" value={formatLatency(p95)} />
          <Stat label="Throughput" value={formatRate(rps)} />
          <Stat label="Error rate" value={formatPct(errorRate)} />
          <Stat
            label="Duration"
            value={formatDuration(run.startedAt, run.endedAt)}
          />
        </div>
        <p className="mt-4 text-muted-foreground text-xs tabular-nums">
          {formatCount(requestCount)} requests
        </p>
      </Section>

      {latencyMetrics.length > 0 ? (
        <div className="space-y-4">
          {latencyMetrics.map((metric) => (
            <MetricTrend key={metric._id} metric={metric} />
          ))}
        </div>
      ) : null}

      {infraMetrics.length > 0 ? <InfraMetrics metrics={infraMetrics} /> : null}
    </div>
  );
};

const DetailSkeleton = () => (
  <div className="mx-auto w-full max-w-5xl space-y-6">
    <Skeleton className="h-10 w-64" />
    <Skeleton className="h-32 w-full rounded-xl" />
    <Skeleton className="h-72 w-full rounded-xl" />
  </div>
);

export const RunDetail = ({ runId }: { runId: Id<"runs"> }) => {
  const detail = useRun(runId);

  if (detail === undefined) {
    return <DetailSkeleton />;
  }

  return <RunDetailView metrics={detail.metrics} run={detail.run} />;
};
