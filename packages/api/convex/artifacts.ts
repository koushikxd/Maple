import { v } from "convex/values";
import { query } from "./_generated/server";
import { listArtifacts } from "./model/artifacts.model";

export const list = query({
  args: {
    projectId: v.id("projects"),
  },
  handler: async (ctx, args) => await listArtifacts(ctx, args.projectId),
});
