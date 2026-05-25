import { internalMutation } from "./_generated/server";
import { appendJobStep } from "./report/jobs.report";

export const appendStep = internalMutation({
  args: {},
  handler: async (ctx) => await appendJobStep(ctx),
});
