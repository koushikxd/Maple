import type { Id } from "../_generated/dataModel";
import type { AnalysisResult } from "../reports";

export const latencyRegressionReport = {
  verdict: "failed",
  title: "PetClinic owners latency regression",
  summary: {
    headline: "Candidate p95 latency regressed on the owners endpoint",
    body: "The candidate run is slower than the baseline window, and CPU shifted in the same interval. This localizes the issue to the owners path without claiming proven causation.",
  },
  evidence: [
    {
      kind: "run",
      id: "runs:candidate" as Id<"runs">,
      label: "Candidate k6 run",
    },
    {
      kind: "run",
      id: "runs:baseline" as Id<"runs">,
      label: "Baseline k6 run",
    },
    {
      kind: "metric",
      id: "metrics:candidate-latency" as Id<"metrics">,
      label: "Candidate http_req_duration p95",
      highlight: {
        kind: "time",
        start: 1_779_876_030_000,
        end: 1_779_876_045_000,
      },
    },
  ],
  recommendation: {
    title: "Inspect owners query loading",
    body: "Review the owners endpoint for an N+1 query or missing fetch join before changing infrastructure limits.",
  },
  steps: [
    {
      agent: "lead",
      kind: "stage",
      status: "started",
      title: "Started report generation",
      summary:
        "Preparing candidate and baseline evidence for deterministic analysis.",
      evidence: [
        {
          kind: "run",
          id: "runs:candidate" as Id<"runs">,
          label: "Candidate run",
        },
        {
          kind: "run",
          id: "runs:baseline" as Id<"runs">,
          label: "Baseline run",
        },
      ],
    },
    {
      agent: "detector",
      kind: "tool",
      status: "succeeded",
      title: "Detected latency regression",
      summary: "The Rust analysis seam returned a failed latency verdict.",
      evidence: [
        {
          kind: "metric",
          id: "metrics:candidate-latency" as Id<"metrics">,
          label: "Candidate latency metric",
        },
      ],
    },
    {
      agent: "correlator",
      kind: "claim",
      status: "succeeded",
      title: "Localized shift to owners path and CPU",
      summary: "Latency and CPU shifted in the same analysis window.",
      evidence: [
        {
          kind: "metric",
          id: "metrics:candidate-latency" as Id<"metrics">,
          label: "Owners latency",
        },
        {
          kind: "metric",
          id: "metrics:candidate-cpu" as Id<"metrics">,
          label: "PetClinic CPU",
        },
      ],
    },
    {
      agent: "skeptic",
      kind: "challenge",
      status: "succeeded",
      title: "Reviewed regression evidence",
      summary:
        "The fixture result keeps the verdict as failed with correlation language only.",
      evidence: [
        {
          kind: "report",
          id: "reports:existing" as Id<"reports">,
          label: "Prior report context",
        },
      ],
    },
  ],
  findings: [
    {
      metricId: "metrics:candidate-latency" as Id<"metrics">,
      type: "regression",
      severity: "high",
      title: "Owners endpoint p95 latency regression",
      summary:
        "The candidate run regressed on owners latency relative to the baseline run.",
      evidence: [
        {
          kind: "run",
          id: "runs:candidate" as Id<"runs">,
          label: "Candidate run",
        },
        {
          kind: "metric",
          id: "metrics:candidate-latency" as Id<"metrics">,
          label: "Candidate p95 latency",
        },
      ],
      recommendation: {
        title: "Check owners data access",
        body: "Review database access on the owners path for extra queries before increasing capacity.",
      },
    },
    {
      metricId: "metrics:candidate-cpu" as Id<"metrics">,
      type: "correlation",
      severity: "medium",
      title: "CPU moved with the latency window",
      summary:
        "CPU rose in the same window as the latency regression, which localizes the likely bottleneck.",
      evidence: [
        {
          kind: "metric",
          id: "metrics:candidate-cpu" as Id<"metrics">,
          label: "Candidate CPU",
        },
      ],
    },
  ],
} as const satisfies AnalysisResult;
