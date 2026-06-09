import { v } from "convex/values";
import type { Doc } from "@/_generated/dataModel";
import {
  artifactKind,
  artifactStatus,
  connectionConfig,
  connectionKind,
  connectionStatus,
  error,
  evidence,
  extractKind,
  findingAnalysis,
  findingStatus,
  findingType,
  recommendation,
  reportStatus,
  reportSummary,
  runSource,
  runStatus,
  runSummary,
  severity,
  verdict,
} from "@/tables/validators.table";

export const projectView = v.object({
  _id: v.id("projects"),
  _creationTime: v.number(),
  name: v.string(),
  slug: v.string(),
  archivedAt: v.optional(v.number()),
  updatedAt: v.number(),
});

export const connectionView = v.object({
  _id: v.id("connections"),
  _creationTime: v.number(),
  projectId: v.id("projects"),
  kind: connectionKind,
  name: v.string(),
  status: connectionStatus,
  config: connectionConfig,
  checkedAt: v.optional(v.number()),
  error: v.optional(error),
  updatedAt: v.number(),
});

export const artifactView = v.object({
  _id: v.id("artifacts"),
  _creationTime: v.number(),
  projectId: v.id("projects"),
  connectionId: v.optional(v.id("connections")),
  storageId: v.id("_storage"),
  source: runSource,
  kind: artifactKind,
  name: v.string(),
  contentType: v.string(),
  checksum: v.string(),
  size: v.number(),
  status: artifactStatus,
  error: v.optional(error),
  deletedAt: v.optional(v.number()),
});

export const extractView = v.object({
  _id: v.id("extracts"),
  _creationTime: v.number(),
  projectId: v.id("projects"),
  artifactId: v.id("artifacts"),
  kind: extractKind,
  text: v.string(),
  lineStart: v.optional(v.number()),
  lineEnd: v.optional(v.number()),
  path: v.optional(v.string()),
  index: v.number(),
});

export const runView = v.object({
  _id: v.id("runs"),
  _creationTime: v.number(),
  projectId: v.id("projects"),
  connectionId: v.optional(v.id("connections")),
  artifactId: v.optional(v.id("artifacts")),
  source: runSource,
  name: v.string(),
  status: runStatus,
  startedAt: v.number(),
  endedAt: v.number(),
  summary: runSummary,
  error: v.optional(error),
  updatedAt: v.number(),
});

export const reportView = v.object({
  _id: v.id("reports"),
  _creationTime: v.number(),
  projectId: v.id("projects"),
  runId: v.id("runs"),
  baselineIds: v.array(v.id("runs")),
  jobId: v.optional(v.id("jobs")),
  status: reportStatus,
  verdict: v.optional(verdict),
  title: v.string(),
  summary: v.optional(reportSummary),
  evidence: v.array(evidence),
  recommendation: v.optional(recommendation),
  error: v.optional(error),
  updatedAt: v.number(),
});

export const findingView = v.object({
  _id: v.id("findings"),
  _creationTime: v.number(),
  projectId: v.id("projects"),
  reportId: v.id("reports"),
  runId: v.id("runs"),
  metricId: v.optional(v.id("metrics")),
  type: findingType,
  severity,
  status: findingStatus,
  title: v.string(),
  summary: v.string(),
  evidence: v.array(evidence),
  recommendation: v.optional(recommendation),
  analysis: v.optional(findingAnalysis),
  updatedAt: v.number(),
});

export const assistantView = v.object({
  answer: v.string(),
  citations: v.array(evidence),
});

/** Dashboard time window. `all` disables the lower time bound. */
export const dashboardRange = v.union(
  v.literal("7d"),
  v.literal("30d"),
  v.literal("all")
);

/** A KPI value with an optional period-over-period change. */
const metricDelta = v.object({
  value: v.optional(v.number()),
  deltaPct: v.optional(v.number()),
});

/** One ready run reduced to its headline summary, for trend charts. */
const trendPoint = v.object({
  runId: v.id("runs"),
  startedAt: v.number(),
  name: v.string(),
  source: runSource,
  p95: v.optional(v.number()),
  errorRate: v.number(),
  requestCount: v.number(),
  durationMs: v.number(),
});

/**
 * Everything the dashboard renders, computed server-side for one project and
 * time range. KPIs compare the latest ready run to the previous one; breakdowns
 * are exact counts (not capped at the recent list). `runs`/`findings`/`reports`
 * carry the trimmed lists the lower panels display.
 */
export const dashboardView = v.object({
  project: projectView,
  range: dashboardRange,
  hasRuns: v.boolean(),
  kpis: v.object({
    verdict: v.optional(verdict),
    reportStatus: v.optional(reportStatus),
    p95: metricDelta,
    errorRate: metricDelta,
    throughput: metricDelta,
    openFindings: v.number(),
  }),
  trend: v.array(trendPoint),
  severity: v.object({
    low: v.number(),
    medium: v.number(),
    high: v.number(),
    critical: v.number(),
  }),
  verdicts: v.object({
    passed: v.number(),
    failed: v.number(),
    inconclusive: v.number(),
  }),
  findingsByType: v.object({
    regression: v.number(),
    anomaly: v.number(),
    correlation: v.number(),
    warning: v.number(),
    baseline: v.number(),
    ingest: v.number(),
  }),
  sources: v.array(v.object({ source: runSource, count: v.number() })),
  totals: v.object({
    runs: v.number(),
    reports: v.number(),
    openFindings: v.number(),
  }),
  runs: v.array(runView),
  findings: v.array(findingView),
  reports: v.array(reportView),
});

export type ProjectView = Pick<
  Doc<"projects">,
  "_id" | "_creationTime" | "name" | "slug" | "archivedAt" | "updatedAt"
>;

export type ConnectionView = Doc<"connections">;

export const toProjectView = (project: Doc<"projects">): ProjectView => ({
  _id: project._id,
  _creationTime: project._creationTime,
  name: project.name,
  slug: project.slug,
  ...(project.archivedAt === undefined
    ? {}
    : { archivedAt: project.archivedAt }),
  updatedAt: project.updatedAt,
});

export const toConnectionView = (
  connection: Doc<"connections">
): ConnectionView => ({
  _id: connection._id,
  _creationTime: connection._creationTime,
  projectId: connection.projectId,
  kind: connection.kind,
  name: connection.name,
  status: connection.status,
  config: connection.config,
  ...(connection.checkedAt === undefined
    ? {}
    : { checkedAt: connection.checkedAt }),
  ...(connection.error === undefined ? {} : { error: connection.error }),
  updatedAt: connection.updatedAt,
});
