import { internalMutation } from "./_generated/server";
import { persistIngest } from "./report/ingest.report";

export const persist = internalMutation({
  args: {},
  handler: async (ctx) => await persistIngest(ctx),
});
