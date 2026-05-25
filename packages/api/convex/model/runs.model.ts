import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

export const listRecentRuns = async (
  ctx: QueryCtx,
  projectId: Id<"projects">
) =>
  await ctx.db
    .query("runs")
    .withIndex("by_projectId_startedAt", (q) => q.eq("projectId", projectId))
    .order("desc")
    .take(20);
