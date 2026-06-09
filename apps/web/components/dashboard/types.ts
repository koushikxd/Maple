import type { ReportStatus, Severity, Verdict } from "@/components/shared/tone";

/** One ready run reduced to its headline summary (mirrors the server view). */
export type TrendPoint = {
  runId: string;
  startedAt: number;
  name: string;
  source: string;
  p95?: number;
  errorRate: number;
  requestCount: number;
  durationMs: number;
};

export type MetricDelta = { value?: number; deltaPct?: number };

export type SeverityCounts = Record<Severity, number>;

export type DashboardKpis = {
  verdict?: Verdict;
  reportStatus?: ReportStatus;
  p95: MetricDelta;
  errorRate: MetricDelta;
  throughput: MetricDelta;
  openFindings: number;
};

export type VerdictCounts = Record<Verdict, number>;

export type FindingType =
  | "regression"
  | "anomaly"
  | "correlation"
  | "warning"
  | "baseline"
  | "ingest";

export type FindingsByType = Record<FindingType, number>;

export type SourceCount = { source: string; count: number };
