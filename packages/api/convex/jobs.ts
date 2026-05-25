import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";
import { requireProject } from "./access/auth.access";
import { appendJobStep } from "./report/jobs.report";
import {
  error,
  evidence,
  jobKind,
  jobStatus,
  jobStep,
  stepAgent,
  stepKind,
  stepStatus,
} from "./tables/validators.table";

const jobView = v.object({
  _id: v.id("jobs"),
  _creationTime: v.number(),
  projectId: v.id("projects"),
  runId: v.id("runs"),
  kind: jobKind,
  status: jobStatus,
  step: v.optional(jobStep),
  error: v.optional(error),
  startedAt: v.optional(v.number()),
  endedAt: v.optional(v.number()),
  updatedAt: v.number(),
});

const stepView = v.object({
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

const traceView = v.object({
  job: jobView,
  steps: v.array(stepView),
});

export const appendStep = internalMutation({
  args: {
    jobId: v.id("jobs"),
    step: v.object({
      agent: v.optional(stepAgent),
      kind: stepKind,
      status: stepStatus,
      title: v.string(),
      summary: v.optional(v.string()),
      evidence: v.array(evidence),
    }),
  },
  returns: v.null(),
  handler: async (ctx, args) => await appendJobStep(ctx, args),
});

export const trace = query({
  args: {
    jobId: v.id("jobs"),
    limit: v.optional(v.number()),
  },
  returns: traceView,
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);

    if (!job) {
      throw new Error("Job not found");
    }

    await requireProject(ctx, job.projectId);

    const steps = await ctx.db
      .query("steps")
      .withIndex("by_jobId_order", (q) => q.eq("jobId", args.jobId))
      .take(Math.min(args.limit ?? 20, 50));

    return { job, steps };
  },
});
