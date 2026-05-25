import { type Infer, v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import {
  artifactView,
  extractView,
  findingView,
  reportView,
  runView,
} from "../access/view.access";
import {
  errorStats,
  evidence,
  findingStatus,
  infraStats,
  labels,
  latencyStats,
  metricKind,
  point,
  stepAgent,
  stepKind,
  stepStatus,
  throughputStats,
} from "../tables/validators.table";

const MAX_RUNS = 20;
const MAX_METRICS = 20;
const MAX_SERIES = 20;
const MAX_REPORTS = 20;
const MAX_FINDINGS = 50;
const MAX_EXTRACTS = 10;
const MAX_ARTIFACT_EXTRACTS = 20;
const MAX_STEPS = 50;
const METRIC_KINDS = ["latency", "throughput", "errorRate", "infra"] as const;
const FINDING_STATUSES = ["open", "acknowledged", "resolved"] as const;
const WHITESPACE = /\s+/;

export const metricView = v.union(
  v.object({
    _id: v.id("metrics"),
    _creationTime: v.number(),
    projectId: v.id("projects"),
    runId: v.id("runs"),
    name: v.string(),
    kind: v.literal("latency"),
    unit: v.literal("ms"),
    labels,
    stats: latencyStats,
  }),
  v.object({
    _id: v.id("metrics"),
    _creationTime: v.number(),
    projectId: v.id("projects"),
    runId: v.id("runs"),
    name: v.string(),
    kind: v.literal("throughput"),
    unit: v.literal("req/s"),
    labels,
    stats: throughputStats,
  }),
  v.object({
    _id: v.id("metrics"),
    _creationTime: v.number(),
    projectId: v.id("projects"),
    runId: v.id("runs"),
    name: v.string(),
    kind: v.literal("errorRate"),
    unit: v.literal("ratio"),
    labels,
    stats: errorStats,
  }),
  v.object({
    _id: v.id("metrics"),
    _creationTime: v.number(),
    projectId: v.id("projects"),
    runId: v.id("runs"),
    name: v.string(),
    kind: v.literal("infra"),
    unit: v.union(v.literal("percent"), v.literal("bytes"), v.literal("count")),
    labels,
    stats: infraStats,
  })
);

export const seriesView = v.object({
  _id: v.id("series"),
  _creationTime: v.number(),
  projectId: v.id("projects"),
  runId: v.id("runs"),
  metricId: v.id("metrics"),
  index: v.number(),
  points: v.array(point),
});

export const stepView = v.object({
  _id: v.id("steps"),
  _creationTime: v.number(),
  projectId: v.id("projects"),
  jobId: v.id("jobs"),
  agent: v.optional(stepAgent),
  kind: stepKind,
  status: stepStatus,
  title: v.string(),
  summary: v.optional(v.string()),
  evidence: v.array(evidence),
  order: v.number(),
});

export const searchRunView = v.object({
  run: runView,
  evidence,
});

export const searchRunDetailView = v.object({
  run: runView,
  metrics: v.array(metricView),
  evidence,
});

export const searchMetricView = v.object({
  metric: metricView,
  evidence,
});

export const searchSeriesView = v.object({
  metric: metricView,
  chunks: v.array(seriesView),
  evidence,
});

export const searchReportView = v.object({
  report: reportView,
  evidence,
});

export const searchReportDetailView = v.object({
  report: reportView,
  findings: v.array(findingView),
  evidence,
});

export const searchFindingView = v.object({
  finding: findingView,
  evidence: v.array(evidence),
});

export const searchExtractView = v.object({
  extract: extractView,
  evidence,
});

export const searchArtifactView = v.object({
  artifact: artifactView,
  extracts: v.array(searchExtractView),
  evidence,
});

export const searchStepsView = v.object({
  job: v.object({
    _id: v.id("jobs"),
    _creationTime: v.number(),
    projectId: v.id("projects"),
    runId: v.id("runs"),
    kind: v.literal("report"),
    status: v.union(
      v.literal("queued"),
      v.literal("running"),
      v.literal("done"),
      v.literal("failed")
    ),
    step: v.optional(
      v.union(
        v.literal("detect"),
        v.literal("correlate"),
        v.literal("review"),
        v.literal("write")
      )
    ),
    error: v.optional(
      v.object({
        code: v.string(),
        message: v.string(),
        detail: v.optional(v.string()),
      })
    ),
    startedAt: v.optional(v.number()),
    endedAt: v.optional(v.number()),
    updatedAt: v.number(),
  }),
  steps: v.array(
    v.object({
      step: stepView,
      evidence,
    })
  ),
});

export const prometheusResultView = v.object({
  provider: v.literal("prometheus"),
  status: v.literal("unsupported"),
  reason: v.string(),
  evidence: v.array(evidence),
});

export const searchMetricsArgs = v.object({
  projectId: v.id("projects"),
  runId: v.optional(v.id("runs")),
  kind: v.optional(metricKind),
  text: v.optional(v.string()),
  limit: v.optional(v.number()),
});

export const listFindingsArgs = v.object({
  projectId: v.id("projects"),
  status: v.optional(findingStatus),
  limit: v.optional(v.number()),
});

type EvidenceRef = Infer<typeof evidence>;
type SearchRun = Infer<typeof searchRunView>;
type SearchRunDetail = Infer<typeof searchRunDetailView>;
type SearchMetric = Infer<typeof searchMetricView>;
type SearchSeries = Infer<typeof searchSeriesView>;
type SearchReport = Infer<typeof searchReportView>;
type SearchReportDetail = Infer<typeof searchReportDetailView>;
type SearchFinding = Infer<typeof searchFindingView>;
type SearchExtract = Infer<typeof searchExtractView>;
type SearchArtifact = Infer<typeof searchArtifactView>;
type SearchSteps = Infer<typeof searchStepsView>;
type PrometheusResult = Infer<typeof prometheusResultView>;
type SearchMetricsArgs = Infer<typeof searchMetricsArgs>;
type ListFindingsArgs = Infer<typeof listFindingsArgs>;

type LimitOptions = {
  limit?: number;
  max: number;
};

type SeriesRead = {
  projectId: Id<"projects">;
  metricId: Id<"metrics">;
  startIndex?: number;
  limit?: number;
};

type ArtifactRead = {
  projectId: Id<"projects">;
  artifactId: Id<"artifacts">;
  startIndex?: number;
  limit?: number;
};

type StepRead = {
  projectId: Id<"projects">;
  jobId: Id<"jobs">;
  startOrder?: number;
  limit?: number;
};

type PrometheusQuery = {
  query: string;
  start?: number;
  end?: number;
};

const getLimit = ({ limit, max }: LimitOptions) =>
  Math.max(1, Math.min(limit ?? max, max));

const runEvidence = (run: Doc<"runs">): EvidenceRef => ({
  kind: "run",
  id: run._id,
  label: run.name,
});

const metricEvidence = (metric: Doc<"metrics">): EvidenceRef => ({
  kind: "metric",
  id: metric._id,
  label: metricLabel(metric),
});

const reportEvidence = (report: Doc<"reports">): EvidenceRef => ({
  kind: "report",
  id: report._id,
  label: report.title,
});

const artifactEvidence = (artifact: Doc<"artifacts">): EvidenceRef => ({
  kind: "artifact",
  id: artifact._id,
  label: artifact.name,
});

const stepEvidence = (step: Doc<"steps">): EvidenceRef => ({
  kind: "step",
  id: step._id,
  label: step.title,
});

const extractEvidence = (
  extract: Doc<"extracts">,
  query?: string
): EvidenceRef => {
  const textHighlight = getTextHighlight(extract.text, query);

  if (textHighlight) {
    return {
      kind: "extract",
      id: extract._id,
      label: extractLabel(extract),
      highlight: textHighlight,
    };
  }

  if (extract.lineStart !== undefined) {
    return {
      kind: "extract",
      id: extract._id,
      label: extractLabel(extract),
      highlight: {
        kind: "line",
        start: extract.lineStart,
        ...(extract.lineEnd === undefined ? {} : { end: extract.lineEnd }),
      },
    };
  }

  if (extract.path !== undefined) {
    return {
      kind: "extract",
      id: extract._id,
      label: extractLabel(extract),
      highlight: {
        kind: "path",
        path: extract.path,
      },
    };
  }

  return {
    kind: "extract",
    id: extract._id,
    label: extractLabel(extract),
  };
};

const seriesEvidence = (
  metric: Doc<"metrics">,
  chunks: Doc<"series">[]
): EvidenceRef => {
  const points = chunks.flatMap((chunk) => chunk.points);

  if (points.length === 0) {
    return metricEvidence(metric);
  }

  return {
    kind: "metric",
    id: metric._id,
    label: metricLabel(metric),
    highlight: {
      kind: "time",
      start: points[0]?.t ?? 0,
      end: points.at(-1)?.t ?? 0,
    },
  };
};

const extractLabel = (extract: Doc<"extracts">) =>
  extract.path ?? `${extract.kind} extract ${extract.index}`;

const metricLabel = (metric: Doc<"metrics">) => {
  const endpoint = metric.labels.endpoint;
  const service = metric.labels.service;
  const target = endpoint ?? service;

  return target === undefined ? metric.name : `${metric.name} ${target}`;
};

const getTextHighlight = (text: string, query?: string) => {
  const term = query?.trim().split(WHITESPACE).find(Boolean);

  if (!term) {
    return null;
  }

  const start = text.toLocaleLowerCase().indexOf(term.toLocaleLowerCase());

  if (start < 0) {
    return null;
  }

  return {
    kind: "text" as const,
    start,
    end: start + term.length,
  };
};

const matchesText = (metric: Doc<"metrics">, text?: string) => {
  const value = text?.trim().toLocaleLowerCase();

  if (!value) {
    return true;
  }

  return [
    metric.name,
    metric.kind,
    metric.unit,
    metric.labels.endpoint,
    metric.labels.method,
    metric.labels.service,
    metric.labels.host,
  ]
    .filter((item): item is string => item !== undefined)
    .some((item) => item.toLocaleLowerCase().includes(value));
};

const listMetricsByRun = async (
  ctx: QueryCtx,
  runId: Id<"runs">,
  kind?: Doc<"metrics">["kind"]
) => {
  const kinds = kind === undefined ? METRIC_KINDS : [kind];
  const groups = await Promise.all(
    kinds.map(
      async (item) =>
        await ctx.db
          .query("metrics")
          .withIndex("by_runId_kind", (q) =>
            q.eq("runId", runId).eq("kind", item)
          )
          .take(MAX_METRICS)
    )
  );

  return groups.flat();
};

export const listRuns = async (
  ctx: QueryCtx,
  projectId: Id<"projects">,
  limit?: number
): Promise<SearchRun[]> => {
  const runs = await ctx.db
    .query("runs")
    .withIndex("by_projectId_startedAt", (q) => q.eq("projectId", projectId))
    .order("desc")
    .take(getLimit({ limit, max: MAX_RUNS }));

  return runs.map((run) => ({
    run,
    evidence: runEvidence(run),
  }));
};

export const getRun = async (
  ctx: QueryCtx,
  projectId: Id<"projects">,
  runId: Id<"runs">
): Promise<SearchRunDetail> => {
  const run = await ctx.db.get(runId);

  if (!run || run.projectId !== projectId) {
    throw new Error("Run not found");
  }

  return {
    run,
    metrics: await listMetricsByRun(ctx, runId),
    evidence: runEvidence(run),
  };
};

export const searchMetrics = async (
  ctx: QueryCtx,
  args: SearchMetricsArgs
): Promise<SearchMetric[]> => {
  const runs =
    args.runId === undefined
      ? (await listRuns(ctx, args.projectId, 5)).map((item) => item.run)
      : [(await getRun(ctx, args.projectId, args.runId)).run];
  const metrics = (
    await Promise.all(
      runs.map(async (run) => await listMetricsByRun(ctx, run._id, args.kind))
    )
  )
    .flat()
    .filter((metric) => metric.projectId === args.projectId)
    .filter((metric) => matchesText(metric, args.text))
    .slice(0, getLimit({ limit: args.limit, max: MAX_METRICS }));

  return metrics.map((metric) => ({
    metric,
    evidence: metricEvidence(metric),
  }));
};

export const readSeries = async (
  ctx: QueryCtx,
  args: SeriesRead
): Promise<SearchSeries> => {
  const metric = await ctx.db.get(args.metricId);

  if (!metric || metric.projectId !== args.projectId) {
    throw new Error("Metric not found");
  }

  const chunks = await ctx.db
    .query("series")
    .withIndex("by_metricId_index", (q) =>
      q.eq("metricId", args.metricId).gte("index", args.startIndex ?? 0)
    )
    .take(getLimit({ limit: args.limit, max: MAX_SERIES }));

  return {
    metric,
    chunks: chunks.filter((chunk) => chunk.projectId === args.projectId),
    evidence: seriesEvidence(metric, chunks),
  };
};

export const listReports = async (
  ctx: QueryCtx,
  projectId: Id<"projects">,
  limit?: number
): Promise<SearchReport[]> => {
  const reports = await ctx.db
    .query("reports")
    .withIndex("by_projectId", (q) => q.eq("projectId", projectId))
    .take(getLimit({ limit, max: MAX_REPORTS }));

  return reports.map((report) => ({
    report,
    evidence: reportEvidence(report),
  }));
};

export const getReport = async (
  ctx: QueryCtx,
  projectId: Id<"projects">,
  reportId: Id<"reports">
): Promise<SearchReportDetail> => {
  const report = await ctx.db.get(reportId);

  if (!report || report.projectId !== projectId) {
    throw new Error("Report not found");
  }

  const findings = await ctx.db
    .query("findings")
    .withIndex("by_reportId", (q) => q.eq("reportId", reportId))
    .take(MAX_FINDINGS);

  return {
    report,
    findings: findings.filter((finding) => finding.projectId === projectId),
    evidence: reportEvidence(report),
  };
};

export const listFindings = async (
  ctx: QueryCtx,
  args: ListFindingsArgs
): Promise<SearchFinding[]> => {
  const limit = getLimit({ limit: args.limit, max: MAX_FINDINGS });
  const statuses =
    args.status === undefined ? FINDING_STATUSES : ([args.status] as const);
  const groups = await Promise.all(
    statuses.map(
      async (status) =>
        await ctx.db
          .query("findings")
          .withIndex("by_projectId_status_updatedAt", (q) =>
            q.eq("projectId", args.projectId).eq("status", status)
          )
          .order("desc")
          .take(limit)
    )
  );

  return groups
    .flat()
    .sort((left, right) => right.updatedAt - left.updatedAt)
    .slice(0, limit)
    .map((finding) => ({
      finding,
      evidence: findingEvidence(finding),
    }));
};

export const searchExtracts = async (
  ctx: QueryCtx,
  projectId: Id<"projects">,
  text: string,
  limit?: number
): Promise<SearchExtract[]> => {
  const query = text.trim();

  if (query.length === 0) {
    return [];
  }

  const extracts = await ctx.db
    .query("extracts")
    .withSearchIndex("search_text", (q) =>
      q.search("text", query).eq("projectId", projectId)
    )
    .take(getLimit({ limit, max: MAX_EXTRACTS }));

  return extracts.map((extract) => ({
    extract,
    evidence: extractEvidence(extract, query),
  }));
};

export const readArtifact = async (
  ctx: QueryCtx,
  args: ArtifactRead
): Promise<SearchArtifact> => {
  const artifact = await ctx.db.get(args.artifactId);

  if (!artifact || artifact.projectId !== args.projectId) {
    throw new Error("Artifact not found");
  }

  const extracts = await ctx.db
    .query("extracts")
    .withIndex("by_artifactId_index", (q) =>
      q.eq("artifactId", args.artifactId).gte("index", args.startIndex ?? 0)
    )
    .take(getLimit({ limit: args.limit, max: MAX_ARTIFACT_EXTRACTS }));

  return {
    artifact,
    extracts: extracts
      .filter((extract) => extract.projectId === args.projectId)
      .map((extract) => ({
        extract,
        evidence: extractEvidence(extract),
      })),
    evidence: artifactEvidence(artifact),
  };
};

export const readSteps = async (
  ctx: QueryCtx,
  args: StepRead
): Promise<SearchSteps> => {
  const job = await ctx.db.get(args.jobId);

  if (!job || job.projectId !== args.projectId) {
    throw new Error("Job not found");
  }

  const steps = await ctx.db
    .query("steps")
    .withIndex("by_jobId_order", (q) =>
      q.eq("jobId", args.jobId).gte("order", args.startOrder ?? 0)
    )
    .take(getLimit({ limit: args.limit, max: MAX_STEPS }));

  return {
    job,
    steps: steps
      .filter((step) => step.projectId === args.projectId)
      .map((step) => ({
        step,
        evidence: stepEvidence(step),
      })),
  };
};

export const queryPrometheus = (_query: PrometheusQuery): PrometheusResult => ({
  provider: "prometheus",
  status: "unsupported",
  reason:
    "Live Prometheus querying is not wired to callable secrets or network fetching in PS-1; no provider data was fetched.",
  evidence: [],
});

const findingEvidence = (finding: Doc<"findings">): EvidenceRef[] => [
  ...finding.evidence,
  {
    kind: "report",
    id: finding.reportId,
    label: `Report for ${finding.title}`,
  },
  {
    kind: "run",
    id: finding.runId,
    label: `Run for ${finding.title}`,
  },
];
