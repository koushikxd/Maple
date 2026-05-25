import { v } from "convex/values";
import { query } from "./_generated/server";
import { listReports } from "./model/reports.model";

export const list = query({
  args: {
    projectId: v.id("projects"),
  },
  handler: async (ctx, args) => await listReports(ctx, args.projectId),
});
