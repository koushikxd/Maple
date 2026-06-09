import { WorkflowManager } from "@convex-dev/workflow";
import { makeFunctionReference } from "convex/server";
import { v } from "convex/values";
import { components, internal } from "@/_generated/api";
import type { Id } from "@/_generated/dataModel";
import type { AnalysisResult, EvidencePack } from "./validators.report";

export const workflow = new WorkflowManager(components.workflow);

const sendReportAlert = makeFunctionReference<
  "action",
  {
    projectId: Id<"projects">;
    reportId: Id<"reports">;
    jobId: Id<"jobs">;
  },
  { status: "sent" | "skipped" | "failed"; reason?: string }
>("alert/send:report");

const enrichFindings = makeFunctionReference<
  "action",
  {
    result: AnalysisResult;
    packs: EvidencePack[];
  },
  AnalysisResult
>("report/finding-narrate:enrich");

const loadFindingPacks = makeFunctionReference<
  "query",
  {
    result: AnalysisResult;
  },
  EvidencePack[]
>("reports:loadFindingPacks");

export const reportWorkflow = workflow.define({
  args: {
    projectId: v.id("projects"),
    runId: v.id("runs"),
    baselineIds: v.array(v.id("runs")),
    reportId: v.id("reports"),
    jobId: v.id("jobs"),
  },
  handler: async (step, args): Promise<void> => {
    const ids = { jobId: args.jobId, reportId: args.reportId };
    const analysisArgs = {
      projectId: args.projectId,
      runId: args.runId,
      baselineIds: args.baselineIds,
      reportId: args.reportId,
    };
    await step.runQuery(internal.reports.loadAnalysis, analysisArgs);
    const analyzed = await step.runAction(
      internal.reports.analyze,
      analysisArgs
    );

    if (!analyzed.ok) {
      await step.runMutation(internal.reports.fail, {
        ...ids,
        error: analyzed.error,
      });

      return;
    }

    try {
      const pack = await step.runQuery(internal.reports.loadPack, {
        result: analyzed.result,
      });
      const result = await step.runAction(internal.report.narrate.narrate, {
        result: analyzed.result,
        pack,
      });
      const packs = await step.runQuery(loadFindingPacks, {
        result,
      });
      const enriched = await step.runAction(enrichFindings, {
        result,
        packs,
      });

      await step.runMutation(internal.reports.complete, {
        ...ids,
        result: enriched,
      });
    } catch (error) {
      await step.runMutation(internal.reports.fail, {
        ...ids,
        error: {
          code: "report_workflow_failed",
          message: error instanceof Error ? error.message : "Report failed",
        },
      });

      return;
    }

    try {
      await step.runAction(sendReportAlert, {
        projectId: args.projectId,
        reportId: args.reportId,
        jobId: args.jobId,
      });
    } catch {
      return;
    }
  },
});
