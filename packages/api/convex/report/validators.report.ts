import { type Infer, v } from "convex/values";
import {
  error,
  evidence,
  findingAnalysis,
  findingType,
  highlight,
  labels,
  metricKind,
  recommendation,
  reportSummary,
  severity,
  stepAgent,
  stepKind,
  stepStatus,
  verdict,
} from "@/tables/validators.table";
import { workerAnalysisRequest } from "@/worker/client.worker";

export const analysisStep = v.object({
  agent: v.optional(stepAgent),
  kind: stepKind,
  status: stepStatus,
  title: v.string(),
  summary: v.optional(v.string()),
  evidence: v.array(evidence),
});

export const analysisFinding = v.object({
  metricId: v.optional(v.id("metrics")),
  type: findingType,
  severity,
  title: v.string(),
  summary: v.string(),
  evidence: v.array(evidence),
  recommendation: v.optional(recommendation),
  analysis: v.optional(findingAnalysis),
});

export const analysisResult = v.object({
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

export const analysisMetricRef = v.object({
  id: v.id("metrics"),
  kind: metricKind,
  labels,
  name: v.string(),
});

export const analysisRefs = v.object({
  baselineIds: v.array(v.id("runs")),
  candidateId: v.id("runs"),
  metrics: v.array(analysisMetricRef),
  reportId: v.id("reports"),
});

export const loadAnalysisResult = v.object({
  refs: analysisRefs,
  request: workerAnalysisRequest,
});

export const completeReportArgs = v.object({
  jobId: v.id("jobs"),
  reportId: v.id("reports"),
  result: analysisResult,
});

export const failReportArgs = v.object({
  jobId: v.id("jobs"),
  reportId: v.id("reports"),
  error,
});

export type AnalysisStep = Infer<typeof analysisStep>;
export type AnalysisFinding = Infer<typeof analysisFinding>;
export type AnalysisResult = Infer<typeof analysisResult>;
export type AnalysisRefs = Infer<typeof analysisRefs>;
export type LoadAnalysisResult = Infer<typeof loadAnalysisResult>;
export type CompleteReportArgs = Infer<typeof completeReportArgs>;
export type FailReportArgs = Infer<typeof failReportArgs>;

const evidenceRefFields = {
  labels: v.optional(labels),
  quote: v.string(),
};

export const evidenceRef = v.union(
  v.object({
    kind: v.literal("connection"),
    id: v.id("connections"),
    label: v.string(),
    highlight: v.optional(highlight),
    ...evidenceRefFields,
  }),
  v.object({
    kind: v.literal("metric"),
    id: v.id("metrics"),
    label: v.string(),
    highlight: v.optional(highlight),
    ...evidenceRefFields,
  }),
  v.object({
    kind: v.literal("artifact"),
    id: v.id("artifacts"),
    label: v.string(),
    highlight: v.optional(highlight),
    ...evidenceRefFields,
  }),
  v.object({
    kind: v.literal("extract"),
    id: v.id("extracts"),
    label: v.string(),
    highlight: v.optional(highlight),
    ...evidenceRefFields,
  }),
  v.object({
    kind: v.literal("step"),
    id: v.id("steps"),
    label: v.string(),
    highlight: v.optional(highlight),
    ...evidenceRefFields,
  }),
  v.object({
    kind: v.literal("run"),
    id: v.id("runs"),
    label: v.string(),
    highlight: v.optional(highlight),
    ...evidenceRefFields,
  }),
  v.object({
    kind: v.literal("report"),
    id: v.id("reports"),
    label: v.string(),
    highlight: v.optional(highlight),
    ...evidenceRefFields,
  })
);

export const evidencePack = v.object({
  verdict,
  summary: reportSummary,
  recommendation: v.optional(recommendation),
  evidence: v.array(evidenceRef),
  budget: v.object({
    maxRefs: v.number(),
    maxCharsPerRef: v.number(),
    maxSeries: v.number(),
    maxPointsPerSeries: v.number(),
  }),
});

export type EvidenceRef = Infer<typeof evidenceRef>;
export type EvidencePack = Infer<typeof evidencePack>;
