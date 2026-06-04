import { makeFunctionReference } from "convex/server";
import { v } from "convex/values";
import type { Id } from "@/_generated/dataModel";
import { action, internalQuery, query } from "@/_generated/server";
import { requireProject } from "@/access/auth.access";
import {
  getReport as getReportResult,
  getRun as getRunResult,
  listFindings as listFindingResults,
  listFindingsArgs,
  listReports as listReportResults,
  listRuns as listRunResults,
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
} from "@/model/search.model";
import type { SecretCredential, StoredSecret } from "@/model/secrets.model";
import {
  preparePrometheus as preparePrometheusResult,
  prometheusResultView,
  queryPrometheus as queryPrometheusResult,
} from "@/provider/prometheus.provider";

type PrometheusArgs = {
  projectId: Id<"projects">;
  connectionId?: Id<"connections">;
  query: string;
  start?: number;
  end?: number;
};

type PrometheusReady = {
  connectionId: Id<"connections">;
  endpoint: string;
  secret: StoredSecret | null;
};

type PreparePrometheusResult =
  | {
      ok: true;
      value: PrometheusReady;
    }
  | {
      ok: false;
      error: {
        provider: "prometheus";
        status: "ready" | "unsupported" | "error";
        reason: string;
        evidence: [];
      };
    };

type SecretCryptoError = {
  code: string;
  message: string;
};

type SecretOpenResult =
  | {
      ok: true;
      value: SecretCredential;
    }
  | {
      ok: false;
      error: SecretCryptoError;
    };

type OpenSecretArgs = {
  stored: StoredSecret;
};

const preparePrometheusQuery = makeFunctionReference<
  "query",
  PrometheusArgs,
  PreparePrometheusResult
>("search:preparePrometheus");

const openSecretAction = makeFunctionReference<
  "action",
  OpenSecretArgs,
  SecretOpenResult
>("secret/crypto.secret:open");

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

export const queryPrometheus = action({
  args: {
    projectId: v.id("projects"),
    connectionId: v.optional(v.id("connections")),
    query: v.string(),
    start: v.optional(v.number()),
    end: v.optional(v.number()),
  },
  returns: prometheusResultView,
  handler: async (ctx, args) => {
    const ready = await ctx.runQuery(preparePrometheusQuery, args);

    if (!ready.ok) {
      return ready.error;
    }

    if (!ready.value.secret) {
      return await queryPrometheusResult(args, ready.value, null);
    }

    const credential = await ctx.runAction(openSecretAction, {
      stored: ready.value.secret,
    });

    if (!credential.ok) {
      return {
        provider: "prometheus" as const,
        status: "error" as const,
        reason: "Prometheus credential is invalid.",
        evidence: [],
      };
    }

    return await queryPrometheusResult(args, ready.value, credential.value);
  },
});

export const preparePrometheus = internalQuery({
  args: {
    projectId: v.id("projects"),
    connectionId: v.optional(v.id("connections")),
    query: v.string(),
    start: v.optional(v.number()),
    end: v.optional(v.number()),
  },
  returns: v.union(
    v.object({
      ok: v.literal(true),
      value: v.object({
        connectionId: v.id("connections"),
        endpoint: v.string(),
        secret: v.union(
          v.object({
            method: v.literal("bearer"),
            token: v.string(),
          }),
          v.object({
            method: v.literal("basic"),
            username: v.string(),
            password: v.string(),
          }),
          v.object({
            method: v.literal("header"),
            headerName: v.string(),
            headerValue: v.string(),
          }),
          v.null()
        ),
      }),
    }),
    v.object({
      ok: v.literal(false),
      error: prometheusResultView,
    })
  ),
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    const ready = await preparePrometheusResult(ctx, args);

    return ready.match(
      (value) => ({ ok: true as const, value }),
      (error) => ({ ok: false as const, error })
    );
  },
});
