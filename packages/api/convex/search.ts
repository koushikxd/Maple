import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireProject } from "./access/auth.access";
import {
  getReport as getReportResult,
  getRun as getRunResult,
  listFindings as listFindingResults,
  listFindingsArgs,
  listReports as listReportResults,
  listRuns as listRunResults,
  prometheusResultView,
  queryPrometheus as queryPrometheusResult,
  readArtifact as readArtifactResult,
  readSeries as readSeriesResult,
  readSteps as readStepsResult,
  searchArtifactView,
  searchExtracts as searchExtractResults,
  searchExtractView,
  searchFindingView,
  searchMetrics as searchMetricResults,
  searchMetricsArgs,
  searchMetricView,
  searchReportDetailView,
  searchReportView,
  searchRunDetailView,
  searchRunView,
  searchSeriesView,
  searchStepsView,
} from "./model/search.model";

export const listRuns = query({
  args: {
    projectId: v.id("projects"),
    limit: v.optional(v.number()),
  },
  returns: v.array(searchRunView),
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await listRunResults(ctx, args.projectId, args.limit);
  },
});

export const getRun = query({
  args: {
    projectId: v.id("projects"),
    runId: v.id("runs"),
  },
  returns: searchRunDetailView,
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await getRunResult(ctx, args.projectId, args.runId);
  },
});

export const searchMetrics = query({
  args: searchMetricsArgs.fields,
  returns: v.array(searchMetricView),
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await searchMetricResults(ctx, args);
  },
});

export const readSeries = query({
  args: {
    projectId: v.id("projects"),
    metricId: v.id("metrics"),
    startIndex: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  returns: searchSeriesView,
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await readSeriesResult(ctx, args);
  },
});

export const listReports = query({
  args: {
    projectId: v.id("projects"),
    limit: v.optional(v.number()),
  },
  returns: v.array(searchReportView),
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await listReportResults(ctx, args.projectId, args.limit);
  },
});

export const getReport = query({
  args: {
    projectId: v.id("projects"),
    reportId: v.id("reports"),
  },
  returns: searchReportDetailView,
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await getReportResult(ctx, args.projectId, args.reportId);
  },
});

export const listFindings = query({
  args: listFindingsArgs.fields,
  returns: v.array(searchFindingView),
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await listFindingResults(ctx, args);
  },
});

export const searchExtracts = query({
  args: {
    projectId: v.id("projects"),
    text: v.string(),
    limit: v.optional(v.number()),
  },
  returns: v.array(searchExtractView),
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await searchExtractResults(
      ctx,
      args.projectId,
      args.text,
      args.limit
    );
  },
});

export const extracts = searchExtracts;

export const readArtifact = query({
  args: {
    projectId: v.id("projects"),
    artifactId: v.id("artifacts"),
    startIndex: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  returns: searchArtifactView,
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await readArtifactResult(ctx, args);
  },
});

export const readSteps = query({
  args: {
    projectId: v.id("projects"),
    jobId: v.id("jobs"),
    startOrder: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  returns: searchStepsView,
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await readStepsResult(ctx, args);
  },
});

export const queryPrometheus = query({
  args: {
    projectId: v.id("projects"),
    query: v.string(),
    start: v.optional(v.number()),
    end: v.optional(v.number()),
  },
  returns: prometheusResultView,
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return queryPrometheusResult(args);
  },
});
