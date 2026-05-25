import { query } from "./_generated/server";
import { listProjects } from "./model/projects.model";

export const list = query({
  args: {},
  handler: async (ctx) => await listProjects(ctx),
});
