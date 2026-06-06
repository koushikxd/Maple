import { WorkflowManager } from "@convex-dev/workflow";
import { v } from "convex/values";
import { components, internal } from "@/_generated/api";

export const workflow = new WorkflowManager(components.workflow);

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

      await step.runMutation(internal.reports.complete, { ...ids, result });
    } catch (error) {
      await step.runMutation(internal.reports.fail, {
        ...ids,
        error: {
          code: "report_workflow_failed",
          message: error instanceof Error ? error.message : "Report failed",
        },
      });
    }
  },
});
