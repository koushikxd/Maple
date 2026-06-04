import { describe, expect, it } from "vitest";
import { k6Quickpizza, prometheusQueryRange } from "@/fixtures/ingest.fixture";
import { latencyRegressionReport } from "@/fixtures/report.fixture";
import { type IngestOutput, persist } from "@/ingest";
import { assertIngestOutput } from "@/report/ingest.report";
import { complete } from "@/reports";
import { readFixture } from "./support/fixture.helper";
import { assertMatches, getFunctionArgs } from "./validator.helper";

type WorkerSuccess<T> = {
  ok: true;
  data: T;
};

const clone = <T>(value: T): T => structuredClone(value);
const mutableOutput = (value: unknown): IngestOutput =>
  structuredClone(value) as IngestOutput;

describe("contract E2E boundary validators", () => {
  it("accepts serialized ingest fixtures at the Convex persistence boundary", () => {
    const args = getFunctionArgs(persist);
    const k6 = readFixture<WorkerSuccess<IngestOutput>>(
      "worker/ingest-k6-captured-response.json"
    );
    const prometheus = readFixture<WorkerSuccess<IngestOutput>>(
      "worker/ingest-prometheus-captured-response.json"
    );
    const normalized = readFixture<IngestOutput>("worker/normalized-run.json");

    for (const output of [
      mutableOutput(k6Quickpizza),
      mutableOutput(prometheusQueryRange),
      k6.data,
      prometheus.data,
      normalized,
    ]) {
      assertMatches(args.result.fieldType, {
        ok: true,
        output,
      });
      expect(() => assertIngestOutput(output)).not.toThrow();
    }

    expect(k6.data.run.name).toBe("k6-baseline.jsonl");
    expect(k6.data.run.summary.requestCount).toBeGreaterThanOrEqual(1000);
    expect(prometheus.data.run.name).toBe("prometheus-baseline.json");
    expect(
      prometheus.data.metrics.some((metric) => metric.unit === "bytes")
    ).toBe(true);
  });

  it("accepts worker parse failures at the Convex persistence boundary", () => {
    const args = getFunctionArgs(persist);

    assertMatches(args.result.fieldType, {
      ok: false,
      error: {
        code: "parse_error",
        message: "artifact could not be parsed",
        detail: "K6: line 1: expected value",
      },
    });
  });

  it("rejects ingest drift through validators that back runtime behavior", () => {
    const args = getFunctionArgs(persist);
    const output = readFixture<IngestOutput>("worker/normalized-run.json");
    const wrongMetricKind = clone(output);
    const unexpectedField = clone(output);
    const unboundedExtract = clone(output);
    const metrics = wrongMetricKind.metrics as unknown as { kind: string }[];

    if (metrics[0] === undefined) {
      throw new Error("fixture must include at least one metric");
    }

    metrics[0].kind = "error_rate";
    (unexpectedField.run as Record<string, unknown>).extra = true;
    unboundedExtract.extracts.push(
      ...Array.from({ length: 9 }, (_, index) => ({
        kind: "json" as const,
        text: `extra ${index}`,
        index: index + 100,
      }))
    );

    expect(() =>
      assertMatches(args.result.fieldType, {
        ok: true,
        output: wrongMetricKind,
      })
    ).toThrow("error_rate");
    expect(() =>
      assertMatches(args.result.fieldType, {
        ok: true,
        output: unexpectedField,
      })
    ).toThrow("extra");
    expect(() =>
      assertMatches(args.result.fieldType, {
        ok: true,
        output: unboundedExtract,
      })
    ).not.toThrow();
    expect(() => assertIngestOutput(unboundedExtract)).toThrow("8 items");
  });

  it("accepts report persistence fixtures through the Convex report args validator", () => {
    const args = getFunctionArgs(complete);

    assertMatches(args.result.fieldType, latencyRegressionReport);
  });

  it("rejects report drift at the Convex report args validator", () => {
    const args = getFunctionArgs(complete);
    const unsupportedVerdict = {
      ...latencyRegressionReport,
      verdict: "warning",
    };
    const missingEvidenceLabel = {
      ...latencyRegressionReport,
      evidence: [
        {
          kind: "run",
          id: "10000runs",
        },
      ],
    };

    expect(() =>
      assertMatches(args.result.fieldType, unsupportedVerdict)
    ).toThrow("warning");
    expect(() =>
      assertMatches(args.result.fieldType, missingEvidenceLabel)
    ).toThrow("label");
  });
});
