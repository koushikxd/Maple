import { type Infer, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import { persistIngest } from "./report/ingest.report";
import {
  artifactKind,
  error,
  errorStats,
  extractKind,
  infraStats,
  labels,
  latencyStats,
  point,
  runSource,
  runSummary,
  throughputStats,
} from "./tables/validators.table";

const runInput = v.object({
  source: runSource,
  name: v.string(),
  startedAt: v.number(),
  endedAt: v.number(),
  summary: runSummary,
});

const metricInput = v.union(
  v.object({
    name: v.string(),
    kind: v.literal("latency"),
    unit: v.literal("ms"),
    labels,
    stats: latencyStats,
  }),
  v.object({
    name: v.string(),
    kind: v.literal("throughput"),
    unit: v.literal("req/s"),
    labels,
    stats: throughputStats,
  }),
  v.object({
    name: v.string(),
    kind: v.literal("errorRate"),
    unit: v.literal("ratio"),
    labels,
    stats: errorStats,
  }),
  v.object({
    name: v.string(),
    kind: v.literal("infra"),
    unit: v.union(v.literal("percent"), v.literal("bytes"), v.literal("count")),
    labels,
    stats: infraStats,
  })
);

const seriesInput = v.object({
  metricIndex: v.number(),
  index: v.number(),
  points: v.array(point),
});

const extractInput = v.object({
  kind: extractKind,
  text: v.string(),
  lineStart: v.optional(v.number()),
  lineEnd: v.optional(v.number()),
  path: v.optional(v.string()),
  index: v.number(),
});

const ingestOutput = v.object({
  run: runInput,
  metrics: v.array(metricInput),
  series: v.array(seriesInput),
  extracts: v.array(extractInput),
});

const artifactInput = v.object({
  connectionId: v.optional(v.id("connections")),
  storageId: v.id("_storage"),
  source: runSource,
  kind: artifactKind,
  name: v.string(),
  contentType: v.string(),
  checksum: v.string(),
  size: v.number(),
});

const ingestResult = v.union(
  v.object({
    ok: v.literal(true),
    output: ingestOutput,
  }),
  v.object({
    ok: v.literal(false),
    error,
    run: v.optional(runInput),
  })
);

const persistResult = v.object({
  artifactId: v.id("artifacts"),
  runId: v.union(v.id("runs"), v.null()),
  counts: v.object({
    artifacts: v.number(),
    runs: v.number(),
    metrics: v.number(),
    series: v.number(),
    extracts: v.number(),
  }),
});

export type IngestRun = Infer<typeof runInput>;
export type IngestMetric = Infer<typeof metricInput>;
export type IngestSeries = Infer<typeof seriesInput>;
export type IngestExtract = Infer<typeof extractInput>;
export type IngestOutput = Infer<typeof ingestOutput>;
export type PersistIngestArgs = {
  authId: string;
  projectId: Id<"projects">;
  artifact: Infer<typeof artifactInput>;
  result: Infer<typeof ingestResult>;
};
export type PersistIngestResult = Infer<typeof persistResult>;

export const persist = internalMutation({
  args: {
    authId: v.string(),
    projectId: v.id("projects"),
    artifact: artifactInput,
    result: ingestResult,
  },
  returns: persistResult,
  handler: async (ctx, args) => await persistIngest(ctx, args),
});
