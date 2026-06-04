import { defineTable } from "convex/server";
import { v } from "convex/values";
import {
  error,
  errorStats,
  infraStats,
  labels,
  latencyStats,
  point,
  runSource,
  runStatus,
  runSummary,
  throughputStats,
} from "./validators.table";

export const runs = defineTable({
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
})
  .index("by_projectId_startedAt", ["projectId", "startedAt"])
  .index("by_artifactId", ["artifactId"]);

export const metrics = defineTable(
  v.union(
    v.object({
      projectId: v.id("projects"),
      runId: v.id("runs"),
      name: v.string(),
      kind: v.literal("latency"),
      unit: v.literal("ms"),
      labels,
      stats: latencyStats,
    }),
    v.object({
      projectId: v.id("projects"),
      runId: v.id("runs"),
      name: v.string(),
      kind: v.literal("throughput"),
      unit: v.literal("req/s"),
      labels,
      stats: throughputStats,
    }),
    v.object({
      projectId: v.id("projects"),
      runId: v.id("runs"),
      name: v.string(),
      kind: v.literal("errorRate"),
      unit: v.literal("ratio"),
      labels,
      stats: errorStats,
    }),
    v.object({
      projectId: v.id("projects"),
      runId: v.id("runs"),
      name: v.string(),
      kind: v.literal("infra"),
      unit: v.union(
        v.literal("percent"),
        v.literal("bytes"),
        v.literal("count")
      ),
      labels,
      stats: infraStats,
    })
  )
).index("by_runId_kind", ["runId", "kind"]);

export const series = defineTable({
  projectId: v.id("projects"),
  runId: v.id("runs"),
  metricId: v.id("metrics"),
  index: v.number(),
  points: v.array(point),
})
  .index("by_metricId_index", ["metricId", "index"])
  .index("by_runId", ["runId"]);
