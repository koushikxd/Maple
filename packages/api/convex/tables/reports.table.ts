import { defineTable } from "convex/server";
import { v } from "convex/values";
import {
  error,
  evidence,
  findingAnalysis,
  findingStatus,
  findingType,
  recommendation,
  reportStatus,
  reportSummary,
  severity,
  verdict,
} from "./validators.table";

export const reports = defineTable({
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
})
  .index("by_projectId", ["projectId"])
  .index("by_projectId_status", ["projectId", "status"])
  .index("by_runId", ["runId"]);

export const findings = defineTable({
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
})
  .index("by_projectId_status_updatedAt", ["projectId", "status", "updatedAt"])
  .index("by_reportId", ["reportId"])
  .index("by_runId", ["runId"]);
