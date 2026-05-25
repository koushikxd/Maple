import { describe, expect, it } from "vitest";
import { readFixture } from "../../tests/support/fixture";
import { k6Quickpizza } from "../fixtures/ingest.fixture";

type WorkerErrorCode =
  | "unsupported_source"
  | "parse_error"
  | "schema_error"
  | "invalid_artifact"
  | "source_unreachable"
  | "not_implemented"
  | "not_enough_baseline"
  | "stale_baseline"
  | "missing_metric"
  | "insufficient_samples"
  | "non_finite_metric";

type WorkerSuccess<T> = {
  ok: true;
  data: T;
};

type WorkerFailure = {
  ok: false;
  error: {
    code: WorkerErrorCode;
    message: string;
    detail?: string;
  };
};

type AnalysisOutput = {
  verdict: "passed" | "failed" | "inconclusive";
  confidence: "high" | "medium" | "low";
  primaryMetric?: string;
  findings: readonly {
    kind: "latency" | "throughput" | "errorRate" | "baseline";
    title: string;
    severity: "low" | "medium" | "high" | "critical";
    metricName: string;
    candidateValue: number;
    baselineValue: number;
    effectSize: number;
    pValue?: number;
    evidence: readonly {
      metricName: string;
      windowStart: number;
      windowEnd: number;
      candidateValue: number;
      baselineValue: number;
      label: string;
    }[];
  }[];
  changePoints: readonly {
    timestamp: number;
    metricName: string;
    windowStart: number;
    windowEnd: number;
    beforeValue: number;
    afterValue: number;
    effectSize: number;
    score: number;
  }[];
  correlations: readonly {
    metricName: string;
    relatedMetricName: string;
    windowStart: number;
    windowEnd: number;
    score: number;
    label: string;
  }[];
  guard: {
    pValue: number;
    practicalEffect: number;
    minSamples: number;
    maxBaselineAgeMs: number;
  };
};

type IngestRequest = {
  source: "k6" | "jmeter" | "gatling" | "prometheus" | "otlp";
  name: string;
  payload:
    | {
        kind: "inline" | "fixture";
        content: string;
      }
    | {
        kind: "fileUrl";
        url: string;
      };
};

const assertWorkerSuccess = <T>(
  response: WorkerSuccess<T> | WorkerFailure
): T => {
  if (response.ok !== true) {
    throw new Error("worker response must be successful");
  }

  return response.data;
};

const assertWorkerFailure = (
  response: WorkerSuccess<unknown> | WorkerFailure
) => {
  if (response.ok !== false) {
    throw new Error("worker response must be a failure");
  }

  if (
    ![
      "unsupported_source",
      "parse_error",
      "schema_error",
      "invalid_artifact",
      "source_unreachable",
      "not_implemented",
      "not_enough_baseline",
      "stale_baseline",
      "missing_metric",
      "insufficient_samples",
      "non_finite_metric",
    ].includes(response.error.code)
  ) {
    throw new Error("worker error code must be stable");
  }

  if (response.error.message.length === 0) {
    throw new Error("worker error message must be present");
  }
};

const analysisFixture = {
  verdict: "failed",
  confidence: "high",
  primaryMetric: "http_req_duration",
  findings: [
    {
      kind: "latency",
      title: "http_req_duration p50 regressed",
      severity: "high",
      metricName: "http_req_duration",
      candidateValue: 183.5,
      baselineValue: 120.166_666_666_666_67,
      effectSize: 0.527_045_769_764_216_4,
      pValue: 0.000_006_925_135_819_235_706,
      evidence: [
        {
          metricName: "http_req_duration",
          windowStart: 1_779_876_060_000,
          windowEnd: 1_779_876_068_000,
          candidateValue: 183.5,
          baselineValue: 120.166_666_666_666_67,
          label: "candidate 183.5 vs baseline 120.16666666666667",
        },
      ],
    },
  ],
  changePoints: [
    {
      timestamp: 1_779_876_063_000,
      metricName: "http_req_duration",
      windowStart: 1_779_876_060_000,
      windowEnd: 1_779_876_067_000,
      beforeValue: 140.333_333_333_333_34,
      afterValue: 187.4,
      effectSize: 0.335_391_923_990_498_8,
      score: 0.335_391_923_990_498_8,
    },
  ],
  correlations: [
    {
      metricName: "http_req_duration",
      relatedMetricName: "process_cpu_seconds_total",
      windowStart: 1_779_876_060_000,
      windowEnd: 1_779_876_067_000,
      score: 0.994_423_076_762_834_6,
      label: "http_req_duration correlates with process_cpu_seconds_total",
    },
  ],
  guard: {
    pValue: 0.05,
    practicalEffect: 0.1,
    minSamples: 3,
    maxBaselineAgeMs: 1_209_600_000,
  },
} as const satisfies AnalysisOutput;

describe("Rust worker response contract", () => {
  it("validates stable worker request and response JSON fixtures", () => {
    const ingestRequest = readFixture<IngestRequest>(
      "worker/ingest-request.json"
    );
    const analyzeRequest = readFixture<{
      baselines: readonly unknown[];
      candidate: unknown;
    }>("worker/analyze-request.json");
    const analyzeResponse = readFixture<WorkerSuccess<AnalysisOutput>>(
      "worker/analyze-response.json"
    );

    expect(ingestRequest.source).toBe("k6");
    expect(ingestRequest.payload.kind).toBe("fileUrl");
    expect(analyzeRequest.baselines).toHaveLength(3);

    const output = assertWorkerSuccess(analyzeResponse);

    expect(output.verdict).toBe("failed");
    expect(output.primaryMetric).toBe("http_req_duration");
    expect(output.findings[0]?.evidence[0]?.metricName).toBe(
      "http_req_duration"
    );
    expect(output.correlations[0]?.label).toContain("correlates");
    expect(output.correlations[0]?.label).not.toContain("caused");
  });

  it("validates representative ingest success response", () => {
    const response = {
      ok: true,
      data: k6Quickpizza,
    } as const satisfies WorkerSuccess<typeof k6Quickpizza>;

    const output = assertWorkerSuccess(response);

    expect(output.run.source).toBe("k6");
    expect(output.metrics[0]?.name).toBe("http_req_duration");
    expect(output.extracts.length).toBeGreaterThan(0);
  });

  it("validates representative analyze success response", () => {
    const response = {
      ok: true,
      data: analysisFixture,
    } as const satisfies WorkerSuccess<AnalysisOutput>;

    const output = assertWorkerSuccess(response);

    expect(output.verdict).toBe("failed");
    expect(output.primaryMetric).toBe("http_req_duration");
    expect(output.findings[0]?.kind).toBe("latency");
  });

  it("validates representative typed error responses", () => {
    const parseError = {
      ok: false,
      error: {
        code: "parse_error",
        message: "artifact could not be parsed",
        detail: "K6: line 1: expected value",
      },
    } as const satisfies WorkerFailure;
    const baselineError = {
      ok: false,
      error: {
        code: "not_enough_baseline",
        message: "at least one baseline run is required",
      },
    } as const satisfies WorkerFailure;

    assertWorkerFailure(parseError);
    assertWorkerFailure(baselineError);
    expect(parseError.error.detail).not.toContain("quickpizza");
  });
});
