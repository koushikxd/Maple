import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

export const searchExtracts = async (
  ctx: QueryCtx,
  projectId: Id<"projects">,
  text: string
) =>
  await ctx.db
    .query("extracts")
    .withSearchIndex("search_text", (q) =>
      q.search("text", text).eq("projectId", projectId)
    )
    .take(10);
