import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

export const listReports = async (ctx: QueryCtx, projectId: Id<"projects">) =>
  await ctx.db
    .query("reports")
    .withIndex("by_projectId", (q) => q.eq("projectId", projectId))
    .take(20);
