import { v } from "convex/values";
import { query } from "./_generated/server";
import { searchExtracts } from "./model/search.model";

export const extracts = query({
  args: {
    projectId: v.id("projects"),
    text: v.string(),
  },
  handler: async (ctx, args) =>
    await searchExtracts(ctx, args.projectId, args.text),
});
