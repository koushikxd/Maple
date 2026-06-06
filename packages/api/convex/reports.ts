import { makeFunctionReference } from "convex/server";
import { type Infer, v } from "convex/values";
import { internal } from "@/_generated/api";
import type { Id } from "@/_generated/dataModel";
import {
  action,
  internalAction,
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
import { assembleFromAnalysis } from "@/report/pack";
import {
  type AnalysisResult,
  analysisResult,
  evidencePack,
} from "@/report/validators.report";
import { workflow } from "@/report/workflow";
import { error } from "@/tables/validators.table";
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
export type {
  AnalysisFinding,
  AnalysisResult,
  AnalysisStep,
} from "@/report/validators.report";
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

    // Pre-validate run existence/readiness synchronously so callers still get a
    // thrown error for bad input. The workflow re-loads inside its own durable
    // step for resumability.
    await ctx.runQuery(loadAnalysisQuery, {
      ...args,
      reportId: started.reportId,
    });

    await workflow.start(
      ctx,
      internal.report.workflow.reportWorkflow,
      {
        ...args,
        ...toReportIds(started),
      },
      {
        onComplete: internal.reports.failFromWorkflow,
        context: toReportIds(started),
      }
    );

    return started;
  },
});

const analyzeResult = v.union(
  v.object({ ok: v.literal(true), result: analysisResult }),
  v.object({ ok: v.literal(false), error })
);

export const analyze = internalAction({
  args: {
    // request/refs cross the Rust-worker boundary (WorkerAnalysisRequest,
    // AnalysisRefs), whose contract lives in client.worker.ts, not a Convex
    // validator. Typing them here would either duplicate the serde shape or
    // smuggle v.any() into a validator. See AGENTS.md schema/worker rules.
    request: v.any(),
    refs: v.any(),
  },
  returns: analyzeResult,
  handler: async (_ctx, args): Promise<Infer<typeof analyzeResult>> => {
    const analyzed = await analyzeWorker(getWorkerConfig(), args.request);

    if (analyzed.isErr()) {
      return { ok: false, error: toReportError(analyzed.error) };
    }

    return { ok: true, result: mapAnalysisOutput(analyzed.value, args.refs) };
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
  // Returns { refs, request } for the Rust-worker boundary; see analyze above.
  returns: v.any(),
  handler: async (ctx, args) => await loadAnalysisRequest(ctx, args),
});

export const loadPack = internalQuery({
  args: {
    result: analysisResult,
  },
  returns: evidencePack,
  handler: async (ctx, args) => await assembleFromAnalysis(ctx, args.result),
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

// @convex-dev/workflow RunResult union (success | failed | canceled). The
// workflow library calls onComplete with this once the run terminates,
// including the library-level conversion of an oversized-step into a FAILED
// run that no in-handler try/catch can observe.
const runResult = v.union(
  v.object({ kind: v.literal("success"), returnValue: v.any() }),
  v.object({ kind: v.literal("failed"), error: v.string() }),
  v.object({ kind: v.literal("canceled") })
);

// onComplete for reportWorkflow. Idempotent against the success path: if the
// workflow already wrote `ready` via complete, the report is no longer
// `generating` and this no-ops. Guards the `generating` check here rather than
// relying on failReportJob's "Report is immutable" throw, because throwing
// inside onComplete is wrong.
export const failFromWorkflow = internalMutation({
  args: {
    workflowId: v.string(),
    context: v.object({
      reportId: v.id("reports"),
      jobId: v.id("jobs"),
    }),
    result: runResult,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (args.result.kind === "success") {
      return null;
    }

    const report = await ctx.db.get(args.context.reportId);

    if (report?.status !== "generating") {
      return null;
    }

    await failReportJob(ctx, {
      jobId: args.context.jobId,
      reportId: args.context.reportId,
      error: {
        code: "report_workflow_failed",
        message:
          args.result.kind === "canceled"
            ? "Report workflow was canceled"
            : args.result.error,
      },
    });

    return null;
  },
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
