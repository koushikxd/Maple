import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireProject } from "./access/auth.access";
import { extractView } from "./access/view.access";
import { searchExtracts } from "./model/search.model";

export const extracts = query({
  args: {
    projectId: v.id("projects"),
    text: v.string(),
  },
  returns: v.array(extractView),
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await searchExtracts(ctx, args.projectId, args.text);
  },
});
