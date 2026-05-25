import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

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
