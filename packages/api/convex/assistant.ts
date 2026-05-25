import { makeFunctionReference } from "convex/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { action } from "./_generated/server";
import { assistantView } from "./access/view.access";
import { askAssistant } from "./report/assistant.report";

type RequireProjectArgs = {
  projectId: Id<"projects">;
};

type ProjectView = {
  _id: Id<"projects">;
  _creationTime: number;
  name: string;
  slug: string;
  archivedAt?: number;
  updatedAt: number;
};

const requireProjectQuery = makeFunctionReference<
  "query",
  RequireProjectArgs,
  ProjectView
>("projects:require");

export const ask = action({
  args: {
    projectId: v.id("projects"),
    question: v.string(),
  },
  returns: assistantView,
  handler: async (ctx, args) => {
    await ctx.runQuery(requireProjectQuery, { projectId: args.projectId });

    return await askAssistant(ctx, args);
  },
});
