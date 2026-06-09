import type { Doc, Id } from "@/_generated/dataModel";
import type { MutationCtx, QueryCtx } from "@/_generated/server";

type CreateFinding = Pick<
  Doc<"findings">,
  | "analysis"
  | "evidence"
  | "metricId"
  | "projectId"
  | "recommendation"
  | "reportId"
  | "runId"
  | "severity"
  | "summary"
  | "title"
  | "type"
>;

export const listOpenFindings = async (
  ctx: QueryCtx,
  projectId: Id<"projects">
) =>
  await ctx.db
    .query("findings")
    .withIndex("by_projectId_status_updatedAt", (q) =>
      q.eq("projectId", projectId).eq("status", "open")
    )
    .order("desc")
    .take(20);

export const listFindingsByStatus = async (
  ctx: QueryCtx,
  projectId: Id<"projects">,
  status: Doc<"findings">["status"],
  limit: number
) =>
  await ctx.db
    .query("findings")
    .withIndex("by_projectId_status_updatedAt", (q) =>
      q.eq("projectId", projectId).eq("status", status)
    )
    .order("desc")
    .take(limit);

export const listOpenFindingsSince = async (
  ctx: QueryCtx,
  projectId: Id<"projects">,
  since: number,
  limit: number
) =>
  await ctx.db
    .query("findings")
    .withIndex("by_projectId_status_updatedAt", (q) =>
      q.eq("projectId", projectId).eq("status", "open").gte("updatedAt", since)
    )
    .order("desc")
    .take(limit);

export const getFinding = async (ctx: QueryCtx, findingId: Id<"findings">) =>
  await ctx.db.get(findingId);

export const createFinding = async (ctx: MutationCtx, finding: CreateFinding) =>
  await ctx.db.insert("findings", {
    projectId: finding.projectId,
    reportId: finding.reportId,
    runId: finding.runId,
    ...(finding.metricId === undefined ? {} : { metricId: finding.metricId }),
    type: finding.type,
    severity: finding.severity,
    status: "open",
    title: finding.title,
    summary: finding.summary,
    evidence: finding.evidence,
    ...(finding.recommendation === undefined
      ? {}
      : { recommendation: finding.recommendation }),
    ...(finding.analysis === undefined ? {} : { analysis: finding.analysis }),
    updatedAt: Date.now(),
  });

export const updateFindingStatus = async (
  ctx: MutationCtx,
  finding: Doc<"findings">,
  status: Doc<"findings">["status"]
) => {
  await ctx.db.patch(finding._id, {
    status,
    updatedAt: Date.now(),
  });
};
