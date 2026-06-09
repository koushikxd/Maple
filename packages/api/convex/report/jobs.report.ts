import type { Doc, Id } from "@/_generated/dataModel";
import type { MutationCtx } from "@/_generated/server";
import { createFinding } from "@/model/findings.model";
import {
  createReport,
  updateReportFailed,
  updateReportReady,
} from "@/model/reports.model";
import { getRun } from "@/model/runs.model";
import type {
  AnalysisFinding,
  AnalysisResult,
  CompleteReportArgs,
  FailReportArgs,
} from "@/report/validators.report";
import type { ReportStartArgs, ReportStartResult } from "@/reports";

export const MIN_BASELINES = 1;
export const MAX_BASELINES = 8;

export const MAX_REPORT_STEPS = 16;
export const MAX_REPORT_FINDINGS = 12;
export const MAX_REPORT_EVIDENCE = 24;
export const MAX_FINDING_EVIDENCE = 12;

type ErrorPayload = NonNullable<Doc<"reports">["error"]>;
type Evidence = Doc<"reports">["evidence"][number];
type StepInput = AnalysisResult["steps"][number];
type AppendJobStepArgs = {
  jobId: Id<"jobs">;
  step: StepInput;
};
type FindArgs = {
  report: Doc<"reports">;
  result: AnalysisResult;
};

const PRODUCT_NOUNS = {
  artifact: true,
  connection: true,
  extract: true,
  metric: true,
  report: true,
  run: true,
  step: true,
} as const satisfies Record<Evidence["kind"], true>;

const toSafeError = (error: ErrorPayload): ErrorPayload => ({
  code: error.code,
  message: error.message,
});

const assertNonEmpty = (value: string, field: string) => {
  if (value.length === 0) {
    throw new Error(`${field} is required`);
  }
};

const assertEvidenceKind = (evidence: Evidence) => {
  if (!PRODUCT_NOUNS[evidence.kind]) {
    throw new Error("evidence kind must be a valid product noun");
  }
};

const assertEvidence = async (
  ctx: MutationCtx,
  projectId: Id<"projects">,
  evidence: Evidence,
  field: string
) => {
  assertEvidenceKind(evidence);
  assertNonEmpty(evidence.label, `${field} label`);

  if (evidence.kind === "connection") {
    const connection = await ctx.db.get(evidence.id);

    if (!connection || connection.projectId !== projectId) {
      throw new Error(`${field} connection evidence not found`);
    }

    return;
  }

  if (evidence.kind === "metric") {
    const metric = await ctx.db.get(evidence.id);

    if (!metric || metric.projectId !== projectId) {
      throw new Error(`${field} metric evidence not found`);
    }

    return;
  }

  if (evidence.kind === "artifact") {
    const artifact = await ctx.db.get(evidence.id);

    if (!artifact || artifact.projectId !== projectId) {
      throw new Error(`${field} artifact evidence not found`);
    }

    return;
  }

  if (evidence.kind === "extract") {
    const extract = await ctx.db.get(evidence.id);

    if (!extract || extract.projectId !== projectId) {
      throw new Error(`${field} extract evidence not found`);
    }

    return;
  }

  if (evidence.kind === "step") {
    const step = await ctx.db.get(evidence.id);

    if (!step || step.projectId !== projectId) {
      throw new Error(`${field} step evidence not found`);
    }

    return;
  }

  if (evidence.kind === "run") {
    const run = await ctx.db.get(evidence.id);

    if (!run || run.projectId !== projectId) {
      throw new Error(`${field} run evidence not found`);
    }

    return;
  }

  const report = await ctx.db.get(evidence.id);

  if (!report || report.projectId !== projectId) {
    throw new Error(`${field} report evidence not found`);
  }
};

const assertEvidenceList = async (
  ctx: MutationCtx,
  projectId: Id<"projects">,
  evidence: Evidence[],
  limit: number,
  field: string
) => {
  if (evidence.length > limit) {
    throw new Error(`${field} evidence must contain at most ${limit} items`);
  }

  for (const item of evidence) {
    await assertEvidence(ctx, projectId, item, field);
  }
};

const assertStep = async (
  ctx: MutationCtx,
  projectId: Id<"projects">,
  step: StepInput,
  index: number
) => {
  assertNonEmpty(step.title, `step ${index} title`);

  if (step.summary !== undefined) {
    assertNonEmpty(step.summary, `step ${index} summary`);
  }

  await assertEvidenceList(
    ctx,
    projectId,
    step.evidence,
    MAX_REPORT_EVIDENCE,
    `step ${index}`
  );
};

const assertFinding = async (
  ctx: MutationCtx,
  projectId: Id<"projects">,
  runId: Id<"runs">,
  finding: AnalysisFinding,
  index: number
) => {
  assertNonEmpty(finding.title, `finding ${index} title`);
  assertNonEmpty(finding.summary, `finding ${index} summary`);

  if (finding.metricId !== undefined) {
    const metric = await ctx.db.get(finding.metricId);

    if (!metric || metric.projectId !== projectId || metric.runId !== runId) {
      throw new Error(`finding ${index} metric must belong to candidate run`);
    }
  }

  await assertEvidenceList(
    ctx,
    projectId,
    finding.evidence,
    MAX_FINDING_EVIDENCE,
    `finding ${index}`
  );

  if (finding.analysis !== undefined) {
    assertNonEmpty(finding.analysis.meaning, `finding ${index} analysis`);
    assertNonEmpty(finding.analysis.next, `finding ${index} next check`);

    if (finding.analysis.caveat !== undefined) {
      assertNonEmpty(finding.analysis.caveat, `finding ${index} caveat`);
    }

    await assertEvidenceList(
      ctx,
      projectId,
      finding.analysis.citations,
      MAX_FINDING_EVIDENCE,
      `finding ${index} analysis`
    );
  }
};

const assertResult = async (
  ctx: MutationCtx,
  report: Doc<"reports">,
  result: AnalysisResult
) => {
  assertNonEmpty(result.title, "report title");
  assertNonEmpty(result.summary.headline, "report summary headline");
  assertNonEmpty(result.summary.body, "report summary body");

  if (result.steps.length === 0 || result.steps.length > MAX_REPORT_STEPS) {
    throw new Error(`steps must contain 1-${MAX_REPORT_STEPS} items`);
  }

  if (result.findings.length > MAX_REPORT_FINDINGS) {
    throw new Error(
      `findings must contain at most ${MAX_REPORT_FINDINGS} items`
    );
  }

  await assertEvidenceList(
    ctx,
    report.projectId,
    result.evidence,
    MAX_REPORT_EVIDENCE,
    "report"
  );

  for (const [index, step] of result.steps.entries()) {
    await assertStep(ctx, report.projectId, step, index);
  }

  for (const [index, finding] of result.findings.entries()) {
    await assertFinding(ctx, report.projectId, report.runId, finding, index);
  }
};

const assertRuns = async (ctx: MutationCtx, args: ReportStartArgs) => {
  if (args.baselineIds.length < MIN_BASELINES) {
    throw new Error(`At least ${MIN_BASELINES} baseline runs are required`);
  }

  if (args.baselineIds.length > MAX_BASELINES) {
    throw new Error(`At most ${MAX_BASELINES} baseline runs are allowed`);
  }

  const candidate = await getRun(ctx, args.runId);

  if (!candidate || candidate.projectId !== args.projectId) {
    throw new Error("Candidate run not found");
  }

  if (candidate.status !== "ready") {
    throw new Error("Candidate run is not ready");
  }

  for (const baselineId of args.baselineIds) {
    const baseline = await getRun(ctx, baselineId);

    if (!baseline || baseline.projectId !== args.projectId) {
      throw new Error("Baseline run not found");
    }

    if (baseline.status !== "ready") {
      throw new Error("Baseline run is not ready");
    }
  }
};

const hasSameBaselines = (left: Id<"runs">[], right: Id<"runs">[]) => {
  if (left.length !== right.length) {
    return false;
  }

  const values = new Set(left);

  return right.every((id) => values.has(id));
};

const getGeneratingReport = async (
  ctx: MutationCtx,
  args: ReportStartArgs
): Promise<ReportStartResult | null> => {
  const reports = await ctx.db
    .query("reports")
    .withIndex("by_runId", (q) => q.eq("runId", args.runId))
    .take(20);
  const report = reports.find(
    (item) =>
      item.projectId === args.projectId &&
      item.status === "generating" &&
      item.jobId !== undefined &&
      hasSameBaselines(item.baselineIds, args.baselineIds)
  );

  if (report?.jobId === undefined) {
    return null;
  }

  const job = await ctx.db.get(report.jobId);

  if (!job || job.status === "done" || job.status === "failed") {
    return null;
  }

  return { jobId: job._id, reportId: report._id, reused: true };
};

const appendStep = async (
  ctx: MutationCtx,
  projectId: Id<"projects">,
  jobId: Id<"jobs">,
  step: StepInput,
  order: number
) =>
  await ctx.db.insert("steps", {
    projectId,
    jobId,
    ...(step.agent === undefined ? {} : { agent: step.agent }),
    kind: step.kind,
    status: step.status,
    title: step.title,
    ...(step.summary === undefined ? {} : { summary: step.summary }),
    evidence: step.evidence,
    order,
  });

const appendFailureStep = async (
  ctx: MutationCtx,
  report: Doc<"reports">,
  error: ErrorPayload
) =>
  await ctx.db.insert("steps", {
    projectId: report.projectId,
    jobId: report.jobId as Id<"jobs">,
    agent: "lead",
    kind: "note",
    status: "failed",
    title: "Report generation failed",
    summary: error.message,
    evidence: [
      {
        kind: "report",
        id: report._id,
        label: "Failed report",
      },
      {
        kind: "run",
        id: report.runId,
        label: "Candidate run",
      },
    ],
    order: 0,
  });

const createFindings = async (
  ctx: MutationCtx,
  args: FindArgs
): Promise<Id<"findings">[]> =>
  await Promise.all(
    args.result.findings.map((finding) =>
      createFinding(ctx, {
        projectId: args.report.projectId,
        reportId: args.report._id,
        runId: args.report.runId,
        ...(finding.metricId === undefined
          ? {}
          : { metricId: finding.metricId }),
        type: finding.type,
        severity: finding.severity,
        title: finding.title,
        summary: finding.summary,
        evidence: finding.evidence,
        ...(finding.recommendation === undefined
          ? {}
          : { recommendation: finding.recommendation }),
        ...(finding.analysis === undefined
          ? {}
          : { analysis: finding.analysis }),
      })
    )
  );

export const startReportJob = async (
  ctx: MutationCtx,
  args: ReportStartArgs
): Promise<ReportStartResult> => {
  await assertRuns(ctx, args);

  const generating = await getGeneratingReport(ctx, args);

  if (generating) {
    return generating;
  }

  const now = Date.now();
  const jobId = await ctx.db.insert("jobs", {
    projectId: args.projectId,
    runId: args.runId,
    kind: "report",
    status: "queued",
    updatedAt: now,
  });
  const reportId = await createReport(ctx, {
    projectId: args.projectId,
    runId: args.runId,
    baselineIds: args.baselineIds,
    jobId,
    status: "generating",
    title: "Generating report",
    evidence: [
      {
        kind: "run",
        id: args.runId,
        label: "Candidate run",
      },
      ...args.baselineIds.map((baselineId) => ({
        kind: "run" as const,
        id: baselineId,
        label: "Baseline run",
      })),
    ],
  });

  return { jobId, reportId, reused: false };
};

export const completeReportJob = async (
  ctx: MutationCtx,
  args: CompleteReportArgs
) => {
  const report: Doc<"reports"> | null = await ctx.db.get(args.reportId);

  if (!report || report.jobId !== args.jobId) {
    throw new Error("Report not found");
  }

  if (report.status !== "generating") {
    throw new Error("Report is immutable");
  }

  const job: Doc<"jobs"> | null = await ctx.db.get(args.jobId);

  if (
    !job ||
    job.projectId !== report.projectId ||
    job.runId !== report.runId
  ) {
    throw new Error("Job not found");
  }

  await assertResult(ctx, report, args.result);

  await ctx.db.patch(job._id, {
    status: "running",
    step: "detect",
    startedAt: Date.now(),
    updatedAt: Date.now(),
  });

  await Promise.all(
    args.result.steps.map((step, index) =>
      appendStep(ctx, report.projectId, job._id, step, index)
    )
  );

  const findingIds = await createFindings(ctx, {
    report,
    result: args.result,
  });

  await updateReportReady(ctx, report, args.result);
  await ctx.db.patch(job._id, {
    status: "done",
    step: "write",
    endedAt: Date.now(),
    updatedAt: Date.now(),
  });

  return {
    reportId: report._id,
    jobId: job._id,
    findingIds,
    status: "ready" as const,
  };
};

export const failReportJob = async (ctx: MutationCtx, args: FailReportArgs) => {
  const report: Doc<"reports"> | null = await ctx.db.get(args.reportId);

  if (!report || report.jobId !== args.jobId) {
    throw new Error("Report not found");
  }

  if (report.status !== "generating") {
    throw new Error("Report is immutable");
  }

  const job: Doc<"jobs"> | null = await ctx.db.get(args.jobId);

  if (
    !job ||
    job.projectId !== report.projectId ||
    job.runId !== report.runId
  ) {
    throw new Error("Job not found");
  }

  const error = toSafeError(args.error);

  await appendFailureStep(ctx, report, error);
  await updateReportFailed(ctx, report, { error });
  await ctx.db.patch(job._id, {
    status: "failed",
    error,
    endedAt: Date.now(),
    updatedAt: Date.now(),
  });

  return {
    reportId: report._id,
    jobId: job._id,
    status: "failed" as const,
  };
};

export const appendJobStep = async (
  ctx: MutationCtx,
  args: AppendJobStepArgs
) => {
  const job = await ctx.db.get(args.jobId);

  if (!job) {
    throw new Error("Job not found");
  }

  if (job.status === "done" || job.status === "failed") {
    throw new Error("Job is closed");
  }

  const latest = await ctx.db
    .query("steps")
    .withIndex("by_jobId_order", (q) => q.eq("jobId", args.jobId))
    .order("desc")
    .take(1);
  const order = latest[0] === undefined ? 0 : latest[0].order + 1;

  if (order >= MAX_REPORT_STEPS) {
    throw new Error(`steps must contain at most ${MAX_REPORT_STEPS} items`);
  }

  await assertStep(ctx, job.projectId, args.step, order);
  await appendStep(ctx, job.projectId, job._id, args.step, order);
  await ctx.db.patch(job._id, {
    status: "running",
    updatedAt: Date.now(),
  });

  return null;
};
