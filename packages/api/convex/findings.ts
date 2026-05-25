import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireProject } from "./access/auth.access";
import { findingView } from "./access/view.access";
import {
  getFinding,
  listFindingsByStatus,
  listOpenFindings,
  updateFindingStatus,
} from "./model/findings.model";
import { findingStatus } from "./tables/validators.table";

export const listOpen = query({
  args: {
    projectId: v.id("projects"),
  },
  returns: v.array(findingView),
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await listOpenFindings(ctx, args.projectId);
  },
});

export const list = query({
  args: {
    projectId: v.id("projects"),
    status: findingStatus,
    limit: v.optional(v.number()),
  },
  returns: v.array(findingView),
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await listFindingsByStatus(
      ctx,
      args.projectId,
      args.status,
      Math.min(args.limit ?? 20, 50)
    );
  },
});

export const get = query({
  args: {
    findingId: v.id("findings"),
  },
  returns: findingView,
  handler: async (ctx, args) => {
    const finding = await getFinding(ctx, args.findingId);

    if (!finding) {
      throw new Error("Finding not found");
    }

    await requireProject(ctx, finding.projectId);

    return finding;
  },
});

export const updateStatus = mutation({
  args: {
    findingId: v.id("findings"),
    projectId: v.id("projects"),
    status: findingStatus,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    const finding = await getFinding(ctx, args.findingId);

    if (!finding || finding.projectId !== args.projectId) {
      throw new Error("Finding not found");
    }

    await updateFindingStatus(ctx, finding, args.status);

    return null;
  },
});
