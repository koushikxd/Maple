import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertAnalysisContract,
  exportAnalysisFixture,
} from "../../../../scripts/check-analysis-contract";
import { readFixture } from "../../tests/support/fixture";
import { type IngestOutput, persist } from "../ingest";
import { assertIngestOutput } from "../report/ingest.report";

type Fields = Record<
  string,
  {
    fieldType: unknown;
    optional: boolean;
  }
>;

type ExportableFunction = {
  exportArgs: () => string;
};

type WorkerSuccess<T> = {
  ok: true;
  data: T;
};

const ROOT = new URL("../../../../", import.meta.url).pathname;

const getFunctionArgs = (fn: ExportableFunction): Fields => {
  const validator = JSON.parse(fn.exportArgs()) as {
    type: string;
    value: Fields;
  };

  if (validator.type !== "object") {
    throw new Error("function args validator must be an object");
  }

  return validator.value;
};

describe("Rust worker response contract", () => {
  it("accepts captured ingest responses at the Convex persistence boundary", () => {
    const args = getFunctionArgs(persist as unknown as ExportableFunction);
    const k6 = readFixture<WorkerSuccess<IngestOutput>>(
      "worker/ingest-k6-captured-response.json"
    );
    const prometheus = readFixture<WorkerSuccess<IngestOutput>>(
      "worker/ingest-prometheus-captured-response.json"
    );
    const normalized = readFixture<IngestOutput>("worker/normalized-run.json");

    expect(args.result).toBeDefined();
    expect(k6.ok).toBe(true);
    expect(prometheus.ok).toBe(true);
    expect(() => assertIngestOutput(k6.data)).not.toThrow();
    expect(() => assertIngestOutput(prometheus.data)).not.toThrow();
    expect(() => assertIngestOutput(normalized)).not.toThrow();
    expect(k6.data.run.name).toBe("k6-baseline.jsonl");
    expect(k6.data.run.summary.requestCount).toBeGreaterThanOrEqual(1000);
    expect(prometheus.data.run.name).toBe("prometheus-baseline.json");
    expect(
      prometheus.data.metrics.some((metric) => metric.unit === "bytes")
    ).toBe(true);
  });

  it("keeps worker request and analysis response fixtures behavior-shaped", () => {
    const ingestRequest = readFixture<{
      source: string;
      payload: { kind: string; url?: string };
    }>("worker/ingest-request.json");
    const analyzeRequest = readFixture<{
      baselines: readonly unknown[];
      candidate: unknown;
    }>("worker/analyze-request.json");
    const analyzeResponse = readFixture<WorkerSuccess<unknown>>(
      "worker/analyze-response.json"
    );
    const output = assertAnalysisContract(analyzeResponse.data);

    expect(ingestRequest).toMatchObject({
      source: "k6",
      payload: {
        kind: "fileUrl",
      },
    });
    expect(ingestRequest.payload.url).toContain("k6-baseline.jsonl");
    expect(analyzeRequest.baselines).toHaveLength(3);
    expect(output.verdict).toBe("failed");
    expect(output.primaryMetric).toBe("http_req_duration");
    expect(output.findings[0]?.evidence[0]?.metricName).toBe(
      "http_req_duration"
    );
    expect(output.correlations[0]?.label).toContain("correlates");
    expect(output.correlations[0]?.label).not.toContain("caused");
  });

  it("exports the same analysis behavior used by the contract E2E script", async () => {
    const output = assertAnalysisContract(await exportAnalysisFixture());

    expect(output.verdict).toBe("failed");
    expect(output.confidence).toBe("high");
    expect(output.primaryMetric).toBe("http_req_duration");
    expect(output.findings[0]?.effectSize).toBeGreaterThan(0.1);
    expect(output.changePoints.length).toBeGreaterThan(0);
    expect(output.correlations.length).toBeGreaterThan(0);
  });

  it("keeps contract E2E wired to real ingest, analysis, smoke, and API checks", () => {
    const script = readFileSync(join(ROOT, "scripts/contract-e2e.ts"), "utf8");

    expect(script).toContain("scripts/check-ingest-fixtures.ts");
    expect(script).toContain("scripts/check-analysis-contract.ts");
    expect(script).toContain("scripts/worker-smoke.ts");
    expect(script).toContain("convex/tests/contract.test.ts");
    expect(script).toContain("convex/tests/ingest.contract.test.ts");
    expect(script).toContain("convex/tests/worker.contract.test.ts");
  });
});
