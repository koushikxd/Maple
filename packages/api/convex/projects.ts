import { v } from "convex/values";
import { internalQuery, mutation, query } from "@/_generated/server";
import { requireProject, requireUser } from "@/access/auth.access";
import {
  connectionView,
  findingView,
  projectView,
  reportView,
  runView,
  toConnectionView,
  toProjectView,
} from "@/access/view.access";
import { authComponent } from "@/auth/auth";
import { listConnections } from "@/model/connections.model";
import { listOpenFindings } from "@/model/findings.model";
import {
  archiveProject,
  createProject,
  listProjects,
} from "@/model/projects.model";
import { listReports } from "@/model/reports.model";
import { listRecentRuns } from "@/model/runs.model";

const overviewView = v.object({
  project: projectView,
  runs: v.array(runView),
  reports: v.array(reportView),
  findings: v.array(findingView),
  connections: v.array(connectionView),
});

export const list = query({
  args: {},
  returns: v.array(projectView),
  handler: async (ctx) => {
    const user = await authComponent.safeGetAuthUser(ctx);
    if (!user) return [];

    return (await listProjects(ctx, user._id)).map(toProjectView);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    slug: v.string(),
  },
  returns: v.id("projects"),
  handler: async (ctx, args) => {
    const { user } = await requireUser(ctx);

    return await createProject(ctx, user, args);
  },
});

export const get = query({
  args: {
    projectId: v.id("projects"),
  },
  returns: projectView,
  handler: async (ctx, args) => {
    const { project } = await requireProject(ctx, args.projectId);

    return toProjectView(project);
  },
});

export const overview = query({
  args: {
    projectId: v.id("projects"),
  },
  returns: overviewView,
  handler: async (ctx, args) => {
    const { project } = await requireProject(ctx, args.projectId);
    const runs = await listRecentRuns(ctx, args.projectId);
    const reports = await listReports(ctx, args.projectId);
    const findings = await listOpenFindings(ctx, args.projectId);
    const connections = await listConnections(ctx, args.projectId);

    return {
      project: toProjectView(project),
      runs,
      reports,
      findings,
      connections: connections.map(toConnectionView),
    };
  },
});

export const archive = mutation({
  args: {
    projectId: v.id("projects"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { project } = await requireProject(ctx, args.projectId);

    await archiveProject(ctx, project);

    return null;
  },
});

export const require = internalQuery({
  args: {
    projectId: v.id("projects"),
  },
  returns: projectView,
  handler: async (ctx, args) => {
    const { project } = await requireProject(ctx, args.projectId);

    return toProjectView(project);
  },
});
