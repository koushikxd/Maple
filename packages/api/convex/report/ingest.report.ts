import type { Doc, Id } from "@/_generated/dataModel";
import type { MutationCtx } from "@/_generated/server";
import { requireProjectForAuth } from "@/access/auth.access";
import type {
  IngestExtract,
  IngestMetric,
  IngestOutput,
  IngestSeries,
  PersistIngestArgs,
  PersistIngestResult,
} from "@/ingest";
import { createArtifact, createExtract } from "@/model/artifacts.model";
import {
  createErrorRateMetric,
  createInfraMetric,
  createMetric,
  createRun,
  createSeries,
  createThroughputMetric,
} from "@/model/runs.model";

export const MAX_EXTRACT_TEXT = 2048;
export const MAX_EXTRACTS = 8;
// Prometheus exports carry one metric per series, so this must clear real
// multi-series snapshots (k6 only emits a handful).
export const MAX_METRICS = 256;
// Total persisted chunks across all metrics.
export const MAX_SERIES_CHUNKS = 512;
export const MAX_SERIES_POINTS = 256;

type ErrorPayload = NonNullable<Doc<"runs">["error"]>;
type LatencyMetric = Omit<
  Extract<Doc<"metrics">, { kind: "latency" }>,
  "_id" | "_creationTime"
>;
type ThroughputMetric = Omit<
  Extract<Doc<"metrics">, { kind: "throughput" }>,
  "_id" | "_creationTime"
>;
type ErrorRateMetric = Omit<
  Extract<Doc<"metrics">, { kind: "errorRate" }>,
  "_id" | "_creationTime"
>;
type InfraMetric = Omit<
  Extract<Doc<"metrics">, { kind: "infra" }>,
  "_id" | "_creationTime"
>;

const assertFinite = (value: number, field: string) => {
  if (!Number.isFinite(value)) {
    throw new Error(`${field} must be finite`);
  }
};

const assertPositiveInteger = (value: number, field: string) => {
  assertFinite(value, field);

  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${field} must be a non-negative integer`);
  }
};

const assertRun = (run: IngestOutput["run"]) => {
  if (run.name.length === 0) {
    throw new Error("run name is required");
  }

  assertFinite(run.startedAt, "run startedAt");
  assertFinite(run.endedAt, "run endedAt");

  if (run.endedAt < run.startedAt) {
    throw new Error("run endedAt must be after startedAt");
  }

  assertFinite(run.summary.durationMs, "summary durationMs");
  assertFinite(run.summary.requestCount, "summary requestCount");
  assertFinite(run.summary.errorRate, "summary errorRate");

  if (run.summary.p95 !== undefined) {
    assertFinite(run.summary.p95, "summary p95");
  }
};

const assertMetric = (metric: IngestMetric, index: number) => {
  if (metric.name.length === 0) {
    throw new Error(`metric ${index} name is required`);
  }

  assertPositiveInteger(metric.stats.count, `metric ${index} count`);

  if (metric.kind === "latency") {
    for (const [field, value] of Object.entries(metric.stats)) {
      if (value !== undefined) {
        assertFinite(value, `metric ${index} ${field}`);
      }
    }
  }

  if (metric.kind !== "latency") {
    for (const [field, value] of Object.entries(metric.stats)) {
      assertFinite(value, `metric ${index} ${field}`);
    }
  }
};

const assertSeries = (series: IngestSeries, output: IngestOutput) => {
  assertPositiveInteger(series.metricIndex, "series metricIndex");
  assertPositiveInteger(series.index, "series index");

  if (series.metricIndex >= output.metrics.length) {
    throw new Error("series metricIndex must reference an existing metric");
  }

  if (series.points.length === 0 || series.points.length > MAX_SERIES_POINTS) {
    throw new Error(`series points must contain 1-${MAX_SERIES_POINTS} points`);
  }

  for (const point of series.points) {
    assertFinite(point.t, "series point t");
    assertFinite(point.v, "series point v");
  }
};

const assertExtract = (extract: IngestExtract) => {
  assertPositiveInteger(extract.index, "extract index");

  if (extract.text.length === 0 || extract.text.length > MAX_EXTRACT_TEXT) {
    throw new Error(`extract text must contain 1-${MAX_EXTRACT_TEXT} chars`);
  }

  if (extract.lineStart !== undefined) {
    assertPositiveInteger(extract.lineStart, "extract lineStart");
  }

  if (extract.lineEnd !== undefined) {
    assertPositiveInteger(extract.lineEnd, "extract lineEnd");
  }

  if (
    extract.lineStart !== undefined &&
    extract.lineEnd !== undefined &&
    extract.lineEnd < extract.lineStart
  ) {
    throw new Error("extract lineEnd must be after lineStart");
  }
};

export const assertIngestOutput = (output: IngestOutput) => {
  assertRun(output.run);

  if (output.metrics.length === 0 || output.metrics.length > MAX_METRICS) {
    throw new Error(`metrics must contain 1-${MAX_METRICS} items`);
  }

  if (output.series.length === 0 || output.series.length > MAX_SERIES_CHUNKS) {
    throw new Error(`series must contain 1-${MAX_SERIES_CHUNKS} chunks`);
  }

  if (output.extracts.length === 0 || output.extracts.length > MAX_EXTRACTS) {
    throw new Error(`extracts must contain 1-${MAX_EXTRACTS} items`);
  }

  output.metrics.forEach(assertMetric);

  for (const series of output.series) {
    assertSeries(series, output);
  }

  for (const extract of output.extracts) {
    assertExtract(extract);
  }
};

const assertArtifactInput = (args: PersistIngestArgs) => {
  const source = args.result.ok
    ? args.result.output.run.source
    : args.result.run?.source;

  if (source !== undefined && args.artifact.source !== source) {
    throw new Error("artifact source must match ingest run source");
  }

  if (args.artifact.name.length === 0) {
    throw new Error("artifact name is required");
  }

  if (args.artifact.contentType.length === 0) {
    throw new Error("artifact contentType is required");
  }

  if (args.artifact.checksum.length === 0) {
    throw new Error("artifact checksum is required");
  }

  assertPositiveInteger(args.artifact.size, "artifact size");
};

const assertConnection = async (ctx: MutationCtx, args: PersistIngestArgs) => {
  if (args.artifact.connectionId === undefined) {
    return;
  }

  const connection = await ctx.db.get(args.artifact.connectionId);

  if (!connection || connection.projectId !== args.projectId) {
    throw new Error("Connection not found");
  }
};

const toSafeError = (error: ErrorPayload): ErrorPayload => ({
  code: error.code,
  message: error.message,
});

const getExistingArtifact = async (
  ctx: MutationCtx,
  args: PersistIngestArgs
) => {
  const artifact = await ctx.db
    .query("artifacts")
    .withIndex("by_storageId", (q) =>
      q.eq("storageId", args.artifact.storageId)
    )
    .unique();

  if (!artifact) {
    return null;
  }

  if (artifact.projectId !== args.projectId) {
    throw new Error("Artifact not found");
  }

  return artifact;
};

const getExistingRun = async (
  ctx: MutationCtx,
  projectId: Id<"projects">,
  artifactId: Id<"artifacts">
) => {
  const run = await ctx.db
    .query("runs")
    .withIndex("by_artifactId", (q) => q.eq("artifactId", artifactId))
    .unique();

  if (run && run.projectId !== projectId) {
    throw new Error("Run not found");
  }

  return run;
};

const reusePersistedArtifact = async (
  ctx: MutationCtx,
  args: PersistIngestArgs
): Promise<PersistIngestResult | null> => {
  const artifact = await getExistingArtifact(ctx, args);

  if (!artifact) {
    return null;
  }

  const run = await getExistingRun(ctx, args.projectId, artifact._id);

  return {
    artifactId: artifact._id,
    runId: run?._id ?? null,
    counts: {
      artifacts: 0,
      runs: 0,
      metrics: 0,
      series: 0,
      extracts: 0,
    },
  };
};

const toMetricBase = (
  projectId: Id<"projects">,
  runId: Id<"runs">,
  metric: IngestMetric
): Pick<Doc<"metrics">, "labels" | "name" | "projectId" | "runId"> => ({
  projectId,
  runId,
  name: metric.name,
  labels: metric.labels,
});

const createIngestMetric = async (
  ctx: MutationCtx,
  projectId: Id<"projects">,
  runId: Id<"runs">,
  metric: IngestMetric
) => {
  const base = toMetricBase(projectId, runId, metric);

  if (metric.kind === "latency") {
    return await createMetric(ctx, {
      ...base,
      kind: metric.kind,
      unit: metric.unit,
      stats: metric.stats,
    } satisfies LatencyMetric);
  }

  if (metric.kind === "throughput") {
    return await createThroughputMetric(ctx, {
      ...base,
      kind: metric.kind,
      unit: metric.unit,
      stats: metric.stats,
    } satisfies ThroughputMetric);
  }

  if (metric.kind === "errorRate") {
    return await createErrorRateMetric(ctx, {
      ...base,
      kind: metric.kind,
      unit: metric.unit,
      stats: metric.stats,
    } satisfies ErrorRateMetric);
  }

  return await createInfraMetric(ctx, {
    ...base,
    kind: metric.kind,
    unit: metric.unit,
    stats: metric.stats,
  } satisfies InfraMetric);
};

const persistReady = async (
  ctx: MutationCtx,
  args: PersistIngestArgs
): Promise<PersistIngestResult> => {
  if (!args.result.ok) {
    throw new Error("expected successful ingest result");
  }

  assertIngestOutput(args.result.output);

  const artifactId = await createArtifact(ctx, {
    ...args.artifact,
    projectId: args.projectId,
  });
  const runId = await createRun(ctx, {
    ...args.result.output.run,
    projectId: args.projectId,
    ...(args.artifact.connectionId === undefined
      ? {}
      : { connectionId: args.artifact.connectionId }),
    artifactId,
    status: "ready",
  });
  const metricIds = await Promise.all(
    args.result.output.metrics.map(
      async (metric) =>
        await createIngestMetric(ctx, args.projectId, runId, metric)
    )
  );
  await Promise.all(
    args.result.output.series.map(async (series) => {
      const metricId = metricIds[series.metricIndex];

      if (!metricId) {
        throw new Error("series metric reference is invalid");
      }

      await createSeries(ctx, {
        projectId: args.projectId,
        runId,
        metricId,
        index: series.index,
        points: series.points,
      });
    })
  );
  await Promise.all(
    args.result.output.extracts.map(
      async (extract) =>
        await createExtract(ctx, {
          ...extract,
          projectId: args.projectId,
          artifactId,
        })
    )
  );

  return {
    artifactId,
    runId,
    counts: {
      artifacts: 1,
      runs: 1,
      metrics: args.result.output.metrics.length,
      series: args.result.output.series.length,
      extracts: args.result.output.extracts.length,
    },
  };
};

const persistFailed = async (
  ctx: MutationCtx,
  args: PersistIngestArgs,
  error: ErrorPayload
): Promise<PersistIngestResult> => {
  if (args.result.ok) {
    throw new Error("expected failed ingest result");
  }

  if (args.result.run !== undefined) {
    assertRun(args.result.run);
  }

  const safeError = toSafeError(error);
  const artifactId = await createArtifact(ctx, {
    ...args.artifact,
    projectId: args.projectId,
    status: "failed",
    error: safeError,
  });

  const runId =
    args.result.run === undefined
      ? null
      : await createRun(ctx, {
          ...args.result.run,
          projectId: args.projectId,
          ...(args.artifact.connectionId === undefined
            ? {}
            : { connectionId: args.artifact.connectionId }),
          artifactId,
          status: "failed",
          error: safeError,
        });

  return {
    artifactId,
    runId,
    // Surface the worker's safe error message to the uploading client so it can
    // show why parsing failed. Only `code`/`message` reach here — the worker
    // client already strips the untrusted `detail`.
    error,
    counts: {
      artifacts: 1,
      runs: runId === null ? 0 : 1,
      metrics: 0,
      series: 0,
      extracts: 0,
    },
  };
};

export const persistIngest = async (
  ctx: MutationCtx,
  args: PersistIngestArgs
): Promise<PersistIngestResult> => {
  await requireProjectForAuth(ctx, args.projectId, args.authId);
  assertArtifactInput(args);
  await assertConnection(ctx, args);

  const existing = await reusePersistedArtifact(ctx, args);

  if (existing) {
    return existing;
  }

  if (args.result.ok) {
    return await persistReady(ctx, args);
  }

  return await persistFailed(ctx, args, args.result.error);
};
