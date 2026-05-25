import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

export const listConnections = async (
  ctx: QueryCtx,
  projectId: Id<"projects">
) =>
  await ctx.db
    .query("connections")
    .withIndex("by_projectId", (q) => q.eq("projectId", projectId))
    .take(20);

export const getConnection = async (
  ctx: QueryCtx,
  connectionId: Id<"connections">
) => await ctx.db.get(connectionId);

type WriteConnectionArgs = {
  kind: Doc<"connections">["kind"];
  name: string;
  config: Doc<"connections">["config"];
};

export const createConnection = async (
  ctx: MutationCtx,
  projectId: Id<"projects">,
  args: WriteConnectionArgs
) =>
  await ctx.db.insert("connections", {
    projectId,
    kind: args.kind,
    name: args.name,
    status: "active",
    config: args.config,
    updatedAt: Date.now(),
  });

export const updateConnection = async (
  ctx: MutationCtx,
  connection: Doc<"connections">,
  args: WriteConnectionArgs
) => {
  await ctx.db.patch(connection._id, {
    kind: args.kind,
    name: args.name,
    config: args.config,
    status: "active",
    updatedAt: Date.now(),
  });
};

export const disableConnection = async (
  ctx: MutationCtx,
  connection: Doc<"connections">
) => {
  await ctx.db.patch(connection._id, {
    status: "disabled",
    updatedAt: Date.now(),
  });
};
