import { defineTable } from "convex/server";
import { v } from "convex/values";
import {
  error,
  evidence,
  jobKind,
  jobStatus,
  jobStep,
  stepAgent,
  stepKind,
  stepStatus,
} from "./validators.table";

export const jobs = defineTable({
  projectId: v.id("projects"),
  runId: v.id("runs"),
  kind: jobKind,
  status: jobStatus,
  step: v.optional(jobStep),
  error: v.optional(error),
  startedAt: v.optional(v.number()),
  endedAt: v.optional(v.number()),
  updatedAt: v.number(),
}).index("by_projectId", ["projectId"]);

export const steps = defineTable({
  projectId: v.id("projects"),
  jobId: v.id("jobs"),
  agent: v.optional(stepAgent),
  kind: stepKind,
  status: stepStatus,
  title: v.string(),
  summary: v.optional(v.string()),
  evidence: v.array(evidence),
  order: v.number(),
}).index("by_jobId_order", ["jobId", "order"]);
