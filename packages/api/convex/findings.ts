import { v } from "convex/values";
import { query } from "./_generated/server";
import { listOpenFindings } from "./model/findings.model";

export const listOpen = query({
  args: {
    projectId: v.id("projects"),
  },
  handler: async (ctx, args) => await listOpenFindings(ctx, args.projectId),
});
