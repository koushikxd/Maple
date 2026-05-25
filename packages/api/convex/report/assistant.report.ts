import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";

type AskArgs = {
  projectId: Id<"projects">;
  question: string;
};

export const askAssistant = async (_ctx: ActionCtx, _args: AskArgs) => ({
  answer: "Assistant scaffold is not implemented yet.",
  citations: [],
});
