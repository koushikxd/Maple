import type { Doc, Id } from "@/_generated/dataModel";
import type { MutationCtx, QueryCtx } from "@/_generated/server";

type CreateReport = Pick<
  Doc<"reports">,
  | "baselineIds"
  | "evidence"
  | "jobId"
  | "projectId"
  | "runId"
  | "status"
  | "title"
>;

type ReadyReport = Pick<
  Doc<"reports">,
  "evidence" | "recommendation" | "summary" | "title" | "verdict"
>;

type FailedReport = {
  error: NonNullable<Doc<"reports">["error"]>;
};

export const listReports = async (ctx: QueryCtx, projectId: Id<"projects">) =>
  await ctx.db
    .query("reports")
    .withIndex("by_projectId", (q) => q.eq("projectId", projectId))
    .take(20);

/**
 * Recent reports created at/after `since` (newest first, bounded by `limit`).
 * `since = 0` returns the most recent `limit` reports. Used for the verdict
 * breakdown — filtered on `_creationTime` since reports have no `startedAt`.
 */
export const listReportsSince = async (
  ctx: QueryCtx,
  projectId: Id<"projects">,
  since: number,
  limit: number
) => {
  const reports = await ctx.db
    .query("reports")
    .withIndex("by_projectId", (q) => q.eq("projectId", projectId))
    .order("desc")
    .take(limit);
  return since === 0
    ? reports
    : reports.filter((report) => report._creationTime >= since);
};

export const getReport = async (ctx: QueryCtx, reportId: Id<"reports">) =>
  await ctx.db.get(reportId);

export const listReportFindings = async (
  ctx: QueryCtx,
  reportId: Id<"reports">
) =>
  await ctx.db
    .query("findings")
    .withIndex("by_reportId", (q) => q.eq("reportId", reportId))
    .take(50);

export const createReport = async (ctx: MutationCtx, report: CreateReport) =>
  await ctx.db.insert("reports", {
    projectId: report.projectId,
    runId: report.runId,
    baselineIds: report.baselineIds,
    jobId: report.jobId,
    status: report.status,
    title: report.title,
    evidence: report.evidence,
    updatedAt: Date.now(),
  });

export const updateReportReady = async (
  ctx: MutationCtx,
  report: Doc<"reports">,
  result: ReadyReport
) => {
  await ctx.db.patch(report._id, {
    status: "ready",
    verdict: result.verdict,
    title: result.title,
    summary: result.summary,
    evidence: result.evidence,
    ...(result.recommendation === undefined
      ? {}
      : { recommendation: result.recommendation }),
    updatedAt: Date.now(),
  });
};

export const updateReportFailed = async (
  ctx: MutationCtx,
  report: Doc<"reports">,
  result: FailedReport
) => {
  await ctx.db.patch(report._id, {
    status: "failed",
    error: result.error,
    updatedAt: Date.now(),
  });
};
