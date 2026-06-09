import type { Doc, Id } from "@/_generated/dataModel";
import type { QueryCtx } from "@/_generated/server";
import { listRunMetrics, listSeriesChunks } from "@/model/runs.model";
import type {
  WorkerAnalysisOutput,
  WorkerFinding,
  WorkerMetric,
  WorkerNormalizedRun,
  WorkerSeries,
} from "@/worker/client.worker";
import type {
  AnalysisFinding,
  AnalysisRefs,
  AnalysisResult,
  LoadAnalysisResult,
} from "./validators.report";

export const MAX_ANALYSIS_SERIES_PER_METRIC = 20;
// Mirror of MAX_REPORT_FINDINGS in jobs.report. Prometheus runs can yield dozens
// of infra findings; the report keeps the strongest few so it stays readable.
const MAX_REPORT_FINDINGS = 12;

type MetricDoc = Doc<"metrics">;
type RunDoc = Doc<"runs">;
type SeriesDoc = Doc<"series">;
type Evidence = AnalysisResult["evidence"][number];
type Recommendation = NonNullable<AnalysisResult["recommendation"]>;

export type RunInput = {
  run: RunDoc;
  metrics: MetricDoc[];
  series: SeriesDoc[];
};

export type MetricRef = {
  id: Id<"metrics">;
  kind: MetricDoc["kind"];
  labels: MetricDoc["labels"];
  name: string;
};

export type LoadAnalysisArgs = {
  baselineIds: Id<"runs">[];
  projectId: Id<"projects">;
  reportId: Id<"reports">;
  runId: Id<"runs">;
};

const REGRESSION_FINDINGS = {
  baseline: "baseline",
  errorRate: "regression",
  infra: "regression",
  latency: "regression",
  throughput: "regression",
} as const satisfies Record<WorkerFinding["kind"], AnalysisFinding["type"]>;

const formatNumber = (value: number) =>
  Number.isInteger(value) ? String(value) : value.toFixed(2);

const getMetricRef = (refs: AnalysisRefs, name: string) =>
  refs.metrics.find((metric) => metric.name === name);

const toWorkerMetric = (metric: MetricDoc): WorkerMetric => ({
  name: metric.name,
  kind: metric.kind,
  unit: metric.unit,
  labels: metric.labels,
  stats: metric.stats,
});

const toWorkerSeries = (
  metrics: MetricDoc[],
  series: SeriesDoc[]
): WorkerSeries[] => {
  const metricIndexes = new Map(
    metrics.map((metric, index) => [metric._id, index])
  );

  return series.map((chunk) => {
    const metricIndex = metricIndexes.get(chunk.metricId);

    if (metricIndex === undefined) {
      throw new Error("Series metric reference is invalid");
    }

    return {
      metricIndex,
      index: chunk.index,
      points: chunk.points,
    };
  });
};

const toNormalizedRun = (input: RunInput): WorkerNormalizedRun => ({
  runId: input.run._id,
  source: input.run.source,
  startedAt: input.run.startedAt,
  endedAt: input.run.endedAt,
  metrics: input.metrics.map(toWorkerMetric),
  series: toWorkerSeries(input.metrics, input.series),
});

const loadRunInput = async (
  ctx: QueryCtx,
  projectId: Id<"projects">,
  runId: Id<"runs">
): Promise<RunInput> => {
  const run = await ctx.db.get(runId);

  if (!run || run.projectId !== projectId) {
    throw new Error("Run not found");
  }

  if (run.status !== "ready") {
    throw new Error("Run is not ready");
  }

  const metrics = await listRunMetrics(ctx, runId);
  const series = (
    await Promise.all(
      metrics.map(
        async (metric) =>
          await listSeriesChunks(
            ctx,
            metric._id,
            0,
            MAX_ANALYSIS_SERIES_PER_METRIC
          )
      )
    )
  ).flat();

  return { run, metrics, series };
};

const getMetricEvidence = (
  metric: MetricRef,
  label: string,
  start?: number,
  end?: number
): Evidence => ({
  kind: "metric",
  id: metric.id,
  label,
  ...(start === undefined || end === undefined
    ? {}
    : {
        highlight: {
          kind: "time",
          start,
          end,
        },
      }),
});

const getRunEvidence = (id: Id<"runs">, label: string): Evidence => ({
  kind: "run",
  id,
  label,
});

const getReportEvidence = (id: Id<"reports">, label: string): Evidence => ({
  kind: "report",
  id,
  label,
});

const getFindingEvidence = (
  finding: WorkerFinding,
  refs: AnalysisRefs
): Evidence[] => {
  const metric = getMetricRef(refs, finding.metricName);
  const first = finding.evidence[0];
  const evidence: Evidence[] = [
    getRunEvidence(refs.candidateId, "Candidate run"),
  ];

  if (metric) {
    evidence.push(
      getMetricEvidence(
        metric,
        first?.label ?? `${finding.metricName} evidence`,
        first?.windowStart,
        first?.windowEnd
      )
    );
  }

  return evidence;
};

const getCorrelationEvidence = (
  metricName: string,
  relatedMetricName: string,
  refs: AnalysisRefs,
  label: string,
  start: number,
  end: number
): Evidence[] => {
  const evidence: Evidence[] = [];
  const metric = getMetricRef(refs, metricName);
  const related = getMetricRef(refs, relatedMetricName);

  if (metric) {
    evidence.push(getMetricEvidence(metric, metricName, start, end));
  }

  if (related) {
    evidence.push(getMetricEvidence(related, label, start, end));
  }

  return evidence.length === 0
    ? [getRunEvidence(refs.candidateId, "Candidate run")]
    : evidence;
};

const getRecommendation = (metricName?: string): Recommendation => ({
  title:
    metricName === undefined
      ? "Review report evidence"
      : `Inspect ${metricName}`,
  body: "Use the cited metric windows to compare the candidate against the baseline before changing infrastructure limits.",
});

const getReportEvidenceList = (
  output: WorkerAnalysisOutput,
  refs: AnalysisRefs
): Evidence[] => {
  const evidence = [
    getRunEvidence(refs.candidateId, "Candidate run"),
    ...refs.baselineIds.map((id) => getRunEvidence(id, "Baseline run")),
  ];
  const metric =
    output.primaryMetric === undefined
      ? undefined
      : getMetricRef(refs, output.primaryMetric);

  return metric === undefined
    ? evidence
    : [...evidence, getMetricEvidence(metric, metric.name)];
};

const getFindingSummary = (finding: WorkerFinding) =>
  `${finding.metricName} compared candidate ${formatNumber(
    finding.candidateValue
  )} against baseline ${formatNumber(finding.baselineValue)}.`;

const toFinding = (
  finding: WorkerFinding,
  refs: AnalysisRefs
): AnalysisFinding => {
  const metric = getMetricRef(refs, finding.metricName);

  return {
    ...(metric === undefined ? {} : { metricId: metric.id }),
    type: REGRESSION_FINDINGS[finding.kind],
    severity: finding.severity,
    title: finding.title,
    summary: getFindingSummary(finding),
    evidence: getFindingEvidence(finding, refs),
    recommendation: getRecommendation(finding.metricName),
  };
};

const getCorrelationFindings = (
  output: WorkerAnalysisOutput,
  refs: AnalysisRefs
): AnalysisFinding[] =>
  output.correlations.map((correlation) => {
    const related = getMetricRef(refs, correlation.relatedMetricName);

    return {
      ...(related === undefined ? {} : { metricId: related.id }),
      type: "correlation",
      severity: "medium",
      title: correlation.label,
      summary: `${correlation.relatedMetricName} moved in the same window as ${correlation.metricName}. This localizes the regression without proving causation.`,
      evidence: getCorrelationEvidence(
        correlation.metricName,
        correlation.relatedMetricName,
        refs,
        correlation.label,
        correlation.windowStart,
        correlation.windowEnd
      ),
    };
  });

const getStepEvidence = (
  output: WorkerAnalysisOutput,
  refs: AnalysisRefs
): Evidence[] => {
  const metric =
    output.primaryMetric === undefined
      ? undefined
      : getMetricRef(refs, output.primaryMetric);

  return metric === undefined
    ? [getRunEvidence(refs.candidateId, "Candidate run")]
    : [getMetricEvidence(metric, metric.name)];
};

const toRefs = (
  args: LoadAnalysisArgs,
  candidateMetrics: MetricDoc[]
): AnalysisRefs => ({
  baselineIds: args.baselineIds,
  candidateId: args.runId,
  metrics: candidateMetrics.map((metric) => ({
    id: metric._id,
    kind: metric.kind,
    labels: metric.labels,
    name: metric.name,
  })),
  reportId: args.reportId,
});

export const loadAnalysisRefs = async (
  ctx: QueryCtx,
  args: LoadAnalysisArgs
): Promise<AnalysisRefs> => {
  const run = await ctx.db.get(args.runId);

  if (!run || run.projectId !== args.projectId) {
    throw new Error("Run not found");
  }

  if (run.status !== "ready") {
    throw new Error("Run is not ready");
  }

  const metrics = await listRunMetrics(ctx, args.runId);

  return toRefs(args, metrics);
};

export const loadAnalysisRequest = async (
  ctx: QueryCtx,
  args: LoadAnalysisArgs
): Promise<LoadAnalysisResult> => {
  const candidate = await loadRunInput(ctx, args.projectId, args.runId);
  const baselines = await Promise.all(
    args.baselineIds.map(
      async (baselineId) => await loadRunInput(ctx, args.projectId, baselineId)
    )
  );

  return {
    refs: toRefs(args, candidate.metrics),
    request: {
      candidate: toNormalizedRun(candidate),
      baselines: baselines.map(toNormalizedRun),
    },
  };
};

export const mapAnalysisOutput = (
  output: WorkerAnalysisOutput,
  refs: AnalysisRefs
): AnalysisResult => {
  const metricName = output.primaryMetric ?? output.findings[0]?.metricName;
  // Keep the strongest regressions by effect magnitude, then fill remaining
  // slots with correlations, so the report stays within MAX_REPORT_FINDINGS.
  const ranked = [...output.findings].sort(
    (a, b) => Math.abs(b.effectSize) - Math.abs(a.effectSize)
  );
  const regressionFindings = ranked
    .slice(0, MAX_REPORT_FINDINGS)
    .map((finding) => toFinding(finding, refs));
  const findings = [
    ...regressionFindings,
    ...getCorrelationFindings(output, refs),
  ].slice(0, MAX_REPORT_FINDINGS);

  // Title reads as a finding, never a system error: `failed` is a detected
  // regression, not a failed report. Keep in sync with `verdictLabel` in
  // `apps/web/components/shared/tone.ts`.
  const verdictPhrase: Record<typeof output.verdict, string> = {
    passed: "passed",
    failed: "— regression detected",
    inconclusive: "inconclusive",
  };

  return {
    verdict: output.verdict,
    title:
      metricName === undefined
        ? "Performance analysis complete"
        : `${metricName} ${verdictPhrase[output.verdict]}`,
    summary: {
      headline:
        output.verdict === "failed"
          ? "Candidate regressed against baseline"
          : "Candidate stayed within the baseline envelope",
      body: `Deterministic analysis returned ${output.verdict} with ${output.confidence} confidence across ${output.findings.length} finding(s), ${output.changePoints.length} change point(s), and ${output.correlations.length} correlation(s).`,
    },
    evidence: getReportEvidenceList(output, refs),
    recommendation: getRecommendation(metricName),
    steps: [
      {
        agent: "lead",
        kind: "stage",
        status: "succeeded",
        title: "Loaded report evidence",
        summary: "Loaded ready candidate and baseline metrics for analysis.",
        evidence: [
          getRunEvidence(refs.candidateId, "Candidate run"),
          ...refs.baselineIds.map((id) => getRunEvidence(id, "Baseline run")),
        ],
      },
      {
        agent: "detector",
        kind: "tool",
        status: "succeeded",
        title: "Analyzed stored runs",
        summary: "Called the Rust worker analyze endpoint.",
        evidence: getStepEvidence(output, refs),
      },
      {
        agent: "correlator",
        kind: "claim",
        status: "succeeded",
        title: "Mapped deterministic output",
        summary:
          "Mapped worker findings and correlations into cited report rows.",
        evidence: findings[0]?.evidence ?? [
          getRunEvidence(refs.candidateId, "Candidate run"),
        ],
      },
      {
        agent: "lead",
        kind: "stage",
        status: "succeeded",
        title: "Wrote ready report",
        summary: "Persisted the report, findings, and trace steps.",
        evidence: [getReportEvidence(refs.reportId, "Generated report")],
      },
    ],
    findings,
  };
};
