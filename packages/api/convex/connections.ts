import { v } from "convex/values";
import { query } from "./_generated/server";
import { listConnections } from "./model/connections.model";

export const list = query({
  args: {
    projectId: v.id("projects"),
  },
  handler: async (ctx, args) => await listConnections(ctx, args.projectId),
});
