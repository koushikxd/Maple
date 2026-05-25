import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireProject } from "./access/auth.access";
import { runView } from "./access/view.access";
import {
  getMetric,
  getRun,
  listRecentRuns,
  listRunMetrics,
  listSeriesChunks,
} from "./model/runs.model";
import {
  errorStats,
  infraStats,
  labels,
  latencyStats,
  metricKind,
  point,
  throughputStats,
} from "./tables/validators.table";

const metricView = v.union(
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

const detailView = v.object({
  run: runView,
  metrics: v.array(metricView),
});

const seriesView = v.object({
  _id: v.id("series"),
  _creationTime: v.number(),
  projectId: v.id("projects"),
  runId: v.id("runs"),
  metricId: v.id("metrics"),
  index: v.number(),
  points: v.array(point),
});

export const listRecent = query({
  args: {
    projectId: v.id("projects"),
  },
  returns: v.array(runView),
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await listRecentRuns(ctx, args.projectId);
  },
});

export const get = query({
  args: {
    runId: v.id("runs"),
  },
  returns: detailView,
  handler: async (ctx, args) => {
    const run = await getRun(ctx, args.runId);

    if (!run) {
      throw new Error("Run not found");
    }

    await requireProject(ctx, run.projectId);

    return {
      run,
      metrics: await listRunMetrics(ctx, args.runId),
    };
  },
});

export const listSeries = query({
  args: {
    metricId: v.id("metrics"),
    kind: metricKind,
    startIndex: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  returns: v.array(seriesView),
  handler: async (ctx, args) => {
    const metric = await getMetric(ctx, args.metricId);

    if (!metric || metric.kind !== args.kind) {
      throw new Error("Metric not found");
    }

    await requireProject(ctx, metric.projectId);

    const limit = Math.min(args.limit ?? 10, 20);
    const startIndex = args.startIndex ?? 0;

    return await listSeriesChunks(ctx, args.metricId, startIndex, limit);
  },
});
