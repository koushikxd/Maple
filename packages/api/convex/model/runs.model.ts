import type { Doc, Id } from "@/_generated/dataModel";
import type { MutationCtx, QueryCtx } from "@/_generated/server";

// Prometheus emits one infra metric per series, so a run can hold many. Match
// the ingest metric cap (MAX_METRICS) so analysis sees every stored metric, not
// an arbitrary alphabetical prefix. Distribution kinds stay small.
const MAX_INFRA_METRICS = 256;
const MAX_DISTRIBUTION_METRICS = 20;

type CreateRun = {
  projectId: Id<"projects">;
  connectionId?: Id<"connections">;
  artifactId?: Id<"artifacts">;
  source: Doc<"runs">["source"];
  name: string;
  status: Doc<"runs">["status"];
  startedAt: number;
  endedAt: number;
  summary: Doc<"runs">["summary"];
  error?: Doc<"runs">["error"];
};

type CreateSeries = {
  projectId: Id<"projects">;
  runId: Id<"runs">;
  metricId: Id<"metrics">;
  index: number;
  points: Doc<"series">["points"];
};

export const listRecentRuns = async (
  ctx: QueryCtx,
  projectId: Id<"projects">
) =>
  await ctx.db
    .query("runs")
    .withIndex("by_projectId_startedAt", (q) => q.eq("projectId", projectId))
    .order("desc")
    .take(20);

export const listRunsSince = async (
  ctx: QueryCtx,
  projectId: Id<"projects">,
  since: number,
  limit: number
) =>
  await ctx.db
    .query("runs")
    .withIndex("by_projectId_startedAt", (q) =>
      q.eq("projectId", projectId).gte("startedAt", since)
    )
    .order("desc")
    .take(limit);

export const hasAnyRun = async (
  ctx: QueryCtx,
  projectId: Id<"projects">
): Promise<boolean> => {
  const [run] = await ctx.db
    .query("runs")
    .withIndex("by_projectId_startedAt", (q) => q.eq("projectId", projectId))
    .take(1);
  return run !== undefined;
};

export const getRun = async (ctx: QueryCtx, runId: Id<"runs">) =>
  await ctx.db.get(runId);

export const listRunMetricsForDelete = async (
  ctx: QueryCtx,
  runId: Id<"runs">
) => await listRunMetrics(ctx, runId);

export const listRunMetrics = async (ctx: QueryCtx, runId: Id<"runs">) => {
  const latency = await ctx.db
    .query("metrics")
    .withIndex("by_runId_kind", (q) =>
      q.eq("runId", runId).eq("kind", "latency")
    )
    .take(MAX_DISTRIBUTION_METRICS);
  const throughput = await ctx.db
    .query("metrics")
    .withIndex("by_runId_kind", (q) =>
      q.eq("runId", runId).eq("kind", "throughput")
    )
    .take(MAX_DISTRIBUTION_METRICS);
  const errorRate = await ctx.db
    .query("metrics")
    .withIndex("by_runId_kind", (q) =>
      q.eq("runId", runId).eq("kind", "errorRate")
    )
    .take(MAX_DISTRIBUTION_METRICS);
  const infra = await ctx.db
    .query("metrics")
    .withIndex("by_runId_kind", (q) => q.eq("runId", runId).eq("kind", "infra"))
    .take(MAX_INFRA_METRICS);

  return [...latency, ...throughput, ...errorRate, ...infra];
};

export const listSeriesChunks = async (
  ctx: QueryCtx,
  metricId: Id<"metrics">,
  startIndex: number,
  limit: number
) =>
  await ctx.db
    .query("series")
    .withIndex("by_metricId_index", (q) =>
      q.eq("metricId", metricId).gte("index", startIndex)
    )
    .take(limit);

export const getMetric = async (ctx: QueryCtx, metricId: Id<"metrics">) =>
  await ctx.db.get(metricId);

export const listRunSeriesForDelete = async (
  ctx: QueryCtx,
  runId: Id<"runs">,
  limit: number
) =>
  await ctx.db
    .query("series")
    .withIndex("by_runId", (q) => q.eq("runId", runId))
    .take(limit);

export const createRun = async (ctx: MutationCtx, run: CreateRun) =>
  await ctx.db.insert("runs", {
    projectId: run.projectId,
    ...(run.connectionId === undefined
      ? {}
      : { connectionId: run.connectionId }),
    ...(run.artifactId === undefined ? {} : { artifactId: run.artifactId }),
    source: run.source,
    name: run.name,
    status: run.status,
    startedAt: run.startedAt,
    endedAt: run.endedAt,
    summary: run.summary,
    ...(run.error === undefined ? {} : { error: run.error }),
    updatedAt: Date.now(),
  });

export const createMetric = async (
  ctx: MutationCtx,
  metric: Omit<
    Extract<Doc<"metrics">, { kind: "latency" }>,
    "_id" | "_creationTime"
  >
) => await ctx.db.insert("metrics", metric);

export const createThroughputMetric = async (
  ctx: MutationCtx,
  metric: Omit<
    Extract<Doc<"metrics">, { kind: "throughput" }>,
    "_id" | "_creationTime"
  >
) => await ctx.db.insert("metrics", metric);

export const createErrorRateMetric = async (
  ctx: MutationCtx,
  metric: Omit<
    Extract<Doc<"metrics">, { kind: "errorRate" }>,
    "_id" | "_creationTime"
  >
) => await ctx.db.insert("metrics", metric);

export const createInfraMetric = async (
  ctx: MutationCtx,
  metric: Omit<
    Extract<Doc<"metrics">, { kind: "infra" }>,
    "_id" | "_creationTime"
  >
) => await ctx.db.insert("metrics", metric);

export const createSeries = async (ctx: MutationCtx, series: CreateSeries) =>
  await ctx.db.insert("series", {
    projectId: series.projectId,
    runId: series.runId,
    metricId: series.metricId,
    index: series.index,
    points: series.points,
  });

export const deleteRunRows = async (ctx: MutationCtx, run: Doc<"runs">) => {
  const series = await listRunSeriesForDelete(ctx, run._id, 1000);

  for (const chunk of series) {
    await ctx.db.delete(chunk._id);
  }

  const metrics = await listRunMetricsForDelete(ctx, run._id);

  for (const metric of metrics) {
    await ctx.db.delete(metric._id);
  }

  await ctx.db.delete(run._id);
};
