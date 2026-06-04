import { makeFunctionReference } from "convex/server";
import { type Infer, v } from "convex/values";
import type { Id } from "@/_generated/dataModel";
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "@/_generated/server";
import { requireProject } from "@/access/auth.access";
import { findingView, reportView } from "@/access/view.access";
import {
  getReport,
  listReportFindings,
  listReports,
} from "@/model/reports.model";
import {
  type LoadAnalysisResult,
  loadAnalysisRequest,
  mapAnalysisOutput,
} from "@/report/analysis.report";
import {
  completeReportJob,
  failReportJob,
  startReportJob,
} from "@/report/jobs.report";
import { orchestrateReport } from "@/report/orchestration.report";
import {
  error,
  evidence,
  findingType,
  recommendation,
  severity,
  stepAgent,
  stepKind,
  stepStatus,
  verdict,
} from "@/tables/validators.table";
import {
  analyze as analyzeWorker,
  type WorkerConfig,
  type WorkerError,
} from "@/worker/client.worker";

const WORKER_URL_ENV = "CRUIZE_WORKER_URL";

const reportStartArgs = v.object({
  projectId: v.id("projects"),
  runId: v.id("runs"),
  baselineIds: v.array(v.id("runs")),
});

const reportStartResult = v.object({
  jobId: v.id("jobs"),
  reportId: v.id("reports"),
  reused: v.boolean(),
});

const analysisStep = v.object({
  agent: v.optional(stepAgent),
  kind: stepKind,
  status: stepStatus,
  title: v.string(),
  summary: v.optional(v.string()),
  evidence: v.array(evidence),
});

const analysisFinding = v.object({
  metricId: v.optional(v.id("metrics")),
  type: findingType,
  severity,
  title: v.string(),
  summary: v.string(),
  evidence: v.array(evidence),
  recommendation: v.optional(recommendation),
});

const analysisResult = v.object({
  verdict,
  title: v.string(),
  summary: v.object({
    headline: v.string(),
    body: v.string(),
  }),
  evidence: v.array(evidence),
  recommendation: v.optional(recommendation),
  steps: v.array(analysisStep),
  findings: v.array(analysisFinding),
});

const reportCompletionResult = v.object({
  reportId: v.id("reports"),
  jobId: v.id("jobs"),
  findingIds: v.array(v.id("findings")),
  status: v.literal("ready"),
});

const reportFailureResult = v.object({
  reportId: v.id("reports"),
  jobId: v.id("jobs"),
  status: v.literal("failed"),
});

type RequireProjectArgs = {
  projectId: Id<"projects">;
};

type ProjectView = {
  _id: Id<"projects">;
  _creationTime: number;
  name: string;
  slug: string;
  archivedAt?: number;
  updatedAt: number;
};

export type ReportStartArgs = Infer<typeof reportStartArgs>;
export type ReportStartResult = Infer<typeof reportStartResult>;
export type AnalysisStep = Infer<typeof analysisStep>;
export type AnalysisFinding = Infer<typeof analysisFinding>;
export type AnalysisResult = Infer<typeof analysisResult>;
export type CompleteReportArgs = {
  jobId: Id<"jobs">;
  reportId: Id<"reports">;
  result: AnalysisResult;
};
export type FailReportArgs = {
  jobId: Id<"jobs">;
  reportId: Id<"reports">;
  error: Infer<typeof error>;
};
export type LoadAnalysisArgs = ReportStartArgs & {
  reportId: Id<"reports">;
};

const requireProjectQuery = makeFunctionReference<
  "query",
  RequireProjectArgs,
  ProjectView
>("projects:require");

const startReportMutation = makeFunctionReference<
  "mutation",
  ReportStartArgs,
  ReportStartResult
>("reports:start");

const loadAnalysisQuery = makeFunctionReference<
  "query",
  LoadAnalysisArgs,
  LoadAnalysisResult
>("reports:loadAnalysis");

const completeReportMutation = makeFunctionReference<
  "mutation",
  CompleteReportArgs,
  Infer<typeof reportCompletionResult>
>("reports:complete");

const failReportMutation = makeFunctionReference<
  "mutation",
  FailReportArgs,
  Infer<typeof reportFailureResult>
>("reports:fail");

const detailView = v.object({
  report: reportView,
  findings: v.array(findingView),
});

const statusView = v.object({
  _id: v.id("reports"),
  status: v.union(
    v.literal("generating"),
    v.literal("ready"),
    v.literal("failed")
  ),
  jobId: v.optional(v.id("jobs")),
  error: v.optional(
    v.object({
      code: v.string(),
      message: v.string(),
      detail: v.optional(v.string()),
    })
  ),
  updatedAt: v.number(),
});

const getWorkerConfig = (): WorkerConfig => ({
  url: process.env[WORKER_URL_ENV],
});

const toReportError = (workerError: WorkerError): Infer<typeof error> => ({
  code: workerError.code,
  message: workerError.message,
});

const toReportIds = (started: ReportStartResult) => ({
  jobId: started.jobId,
  reportId: started.reportId,
});

export const list = query({
  args: {
    projectId: v.id("projects"),
  },
  returns: v.array(reportView),
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await listReports(ctx, args.projectId);
  },
});

export const start = mutation({
  args: reportStartArgs.fields,
  returns: reportStartResult,
  handler: async (ctx, args) => {
    await requireProject(ctx, args.projectId);

    return await startReportJob(ctx, args);
  },
});

export const generate = action({
  args: reportStartArgs.fields,
  returns: reportStartResult,
  handler: async (ctx, args) => {
    await ctx.runQuery(requireProjectQuery, { projectId: args.projectId });

    const started = await ctx.runMutation(startReportMutation, args);

    if (started.reused) {
      return started;
    }

    try {
      const loaded = await ctx.runQuery(loadAnalysisQuery, {
        ...args,
        reportId: started.reportId,
      });
      const analyzed = await analyzeWorker(getWorkerConfig(), loaded.request);

      if (analyzed.isErr()) {
        await ctx.runMutation(failReportMutation, {
          ...toReportIds(started),
          error: toReportError(analyzed.error),
        });

        return started;
      }

      const result = await orchestrateReport(
        mapAnalysisOutput(analyzed.value, loaded.refs)
      );

      await ctx.runMutation(completeReportMutation, {
        ...toReportIds(started),
        result,
      });

      return started;
    } catch (cause) {
      await ctx.runMutation(failReportMutation, {
        ...toReportIds(started),
        error: {
          code: "report_generation_failed",
          message:
            cause instanceof Error ? cause.message : "Report generation failed",
        },
      });

      return started;
    }
  },
});

export const get = query({
  args: {
    reportId: v.id("reports"),
  },
  returns: detailView,
  handler: async (ctx, args) => {
    const report = await getReport(ctx, args.reportId);

    if (!report) {
      throw new Error("Report not found");
    }

    await requireProject(ctx, report.projectId);

    return {
      report,
      findings: await listReportFindings(ctx, args.reportId),
    };
  },
});

export const complete = internalMutation({
  args: {
    jobId: v.id("jobs"),
    reportId: v.id("reports"),
    result: analysisResult,
  },
  returns: reportCompletionResult,
  handler: async (ctx, args) => await completeReportJob(ctx, args),
});

export const loadAnalysis = internalQuery({
  args: {
    projectId: v.id("projects"),
    runId: v.id("runs"),
    baselineIds: v.array(v.id("runs")),
    reportId: v.id("reports"),
  },
  returns: v.any(),
  handler: async (ctx, args) => await loadAnalysisRequest(ctx, args),
});

export const fail = internalMutation({
  args: {
    jobId: v.id("jobs"),
    reportId: v.id("reports"),
    error,
  },
  returns: reportFailureResult,
  handler: async (ctx, args) => await failReportJob(ctx, args),
});

export const status = query({
  args: {
    reportId: v.id("reports"),
  },
  returns: statusView,
  handler: async (ctx, args) => {
    const report = await getReport(ctx, args.reportId);

    if (!report) {
      throw new Error("Report not found");
    }

    await requireProject(ctx, report.projectId);

    return {
      _id: report._id,
      status: report.status,
      ...(report.jobId === undefined ? {} : { jobId: report.jobId }),
      ...(report.error === undefined ? {} : { error: report.error }),
      updatedAt: report.updatedAt,
    };
  },
});
