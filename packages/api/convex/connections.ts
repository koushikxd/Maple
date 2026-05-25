import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireProject } from "./access/auth.access";
import { connectionView, toConnectionView } from "./access/view.access";
import {
  createConnection,
  disableConnection,
  getConnection,
  listConnections,
  updateConnection,
} from "./model/connections.model";
import { connectionConfig, connectionKind } from "./tables/validators.table";

const writeArgs = {
  kind: connectionKind,
  name: v.string(),
  config: connectionConfig,
};

export const list = query({
  args: {
    projectId: v.id("projects"),
  },
  returns: v.array(connectionView),
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return (await listConnections(ctx, args.projectId)).map(toConnectionView);
  },
});

export const get = query({
  args: {
    connectionId: v.id("connections"),
  },
  returns: connectionView,
  handler: async (ctx, args) => {
    const connection = await getConnection(ctx, args.connectionId);

    if (!connection) {
      throw new Error("Connection not found");
    }

    await requireProject(ctx, connection.projectId);

    return toConnectionView(connection);
  },
});

export const create = mutation({
  args: {
    projectId: v.id("projects"),
    ...writeArgs,
  },
  returns: v.id("connections"),
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await createConnection(ctx, args.projectId, args);
  },
});

export const update = mutation({
  args: {
    connectionId: v.id("connections"),
    ...writeArgs,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const connection = await getConnection(ctx, args.connectionId);

    if (!connection) {
      throw new Error("Connection not found");
    }

    await requireProject(ctx, connection.projectId);
    await updateConnection(ctx, connection, args);

    return null;
  },
});

export const disable = mutation({
  args: {
    connectionId: v.id("connections"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const connection = await getConnection(ctx, args.connectionId);

    if (!connection) {
      throw new Error("Connection not found");
    }

    await requireProject(ctx, connection.projectId);
    await disableConnection(ctx, connection);

    return null;
  },
});
