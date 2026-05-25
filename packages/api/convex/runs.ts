import { v } from "convex/values";
import { query } from "./_generated/server";
import { listRecentRuns } from "./model/runs.model";

export const listRecent = query({
  args: {
    projectId: v.id("projects"),
  },
  handler: async (ctx, args) => await listRecentRuns(ctx, args.projectId),
});
