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
    // Refs-only step return (tiny) keeps the ~1.49 MiB series off the 800 KiB
    // step boundary; the action re-loads the full request in-process.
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

    // Belt-and-suspenders with onComplete: a throw from loadPack/narrate (e.g.
    // a NaN stat the pack rejects) is routed to a `failed` report here, while
    // onComplete still catches the library-level step failures a try/catch
    // cannot (an oversized step the library converts to a FAILED run).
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
