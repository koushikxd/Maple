import { v } from "convex/values";
import { action } from "./_generated/server";
import { askAssistant } from "./report/assistant.report";

export const ask = action({
  args: {
    projectId: v.id("projects"),
    question: v.string(),
  },
  handler: async (ctx, args) => await askAssistant(ctx, args),
});
