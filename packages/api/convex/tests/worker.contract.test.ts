import { afterEach, describe, expect, it, vi } from "vitest";
import { type IngestOutput, persist } from "@/ingest";
import { assertIngestOutput, MAX_METRICS } from "@/report/ingest.report";
import {
  analyze,
  health,
  ingest,
  type WorkerAnalysisRequest,
  type WorkerIngestRequest,
} from "@/worker/client.worker";
import {
  assertAnalysisContract,
  exportAnalysisFixture,
} from "../../../../scripts/check-analysis-contract";
import { readFixture } from "./support/fixture.helper";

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

const SECRET_URL = "https://user:pass@worker.test?token=abc123";
const SECRET_STRINGS = [
  "pass",
  "token=abc123",
  "Authorization",
  "Bearer",
  "cookie",
  "raw secret payload",
] as const;

afterEach(() => {
  vi.unstubAllGlobals();
});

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

const assertSafeError = (value: unknown) => {
  const text = JSON.stringify(value);

  for (const secret of SECRET_STRINGS) {
    if (text.includes(secret)) {
      throw new Error(`safe error leaked ${secret}`);
    }
  }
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

  it("accepts many-series Prometheus output up to the metric cap", () => {
    const prometheus = readFixture<WorkerSuccess<IngestOutput>>(
      "worker/ingest-prometheus-captured-response.json"
    );
    const [metric] = prometheus.data.metrics;
    const withMetrics = (count: number): IngestOutput => ({
      ...prometheus.data,
      // Prometheus emits one metric per series; real exports have many.
      metrics: Array.from({ length: count }, () => structuredClone(metric)),
    });

    expect(() => assertIngestOutput(withMetrics(149))).not.toThrow();
    expect(() => assertIngestOutput(withMetrics(MAX_METRICS))).not.toThrow();
    expect(() => assertIngestOutput(withMetrics(MAX_METRICS + 1))).toThrow(
      `1-${MAX_METRICS}`
    );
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
        kind: "url",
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

  it("calls worker ingest and returns validated output", async () => {
    const request = readFixture<WorkerIngestRequest>(
      "worker/ingest-request.json"
    );
    const response = readFixture<WorkerSuccess<IngestOutput>>(
      "worker/ingest-k6-captured-response.json"
    );
    const fetchWorker = vi.fn(
      async () =>
        new Response(JSON.stringify(response), {
          headers: { "content-type": "application/json" },
          status: 200,
        })
    );
    vi.stubGlobal("fetch", fetchWorker);

    const result = await ingest({ url: "http://worker.test" }, request);

    expect(result.isOk()).toBe(true);

    if (result.isErr()) {
      throw new Error(result.error.message);
    }

    expect(fetchWorker).toHaveBeenCalledWith(
      "http://worker.test/ingest",
      expect.objectContaining({ method: "POST" })
    );
    expect(result.value.run.name).toBe("k6-baseline.jsonl");
    expect(() => assertIngestOutput(result.value)).not.toThrow();
  });

  it("calls worker health and returns ready status", async () => {
    const fetchWorker = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true, status: "ready" }), {
          headers: { "content-type": "application/json" },
          status: 200,
        })
    );
    vi.stubGlobal("fetch", fetchWorker);

    const result = await health({ url: "http://worker.test/base/" });

    expect(result.isOk()).toBe(true);

    if (result.isErr()) {
      throw new Error(result.error.message);
    }

    expect(fetchWorker).toHaveBeenCalledWith(
      "http://worker.test/base/health",
      expect.objectContaining({ method: "GET" })
    );
    expect(result.value).toEqual({ ok: true, status: "ready" });
  });

  it("calls worker analyze and returns validated output", async () => {
    const request = readFixture<WorkerAnalysisRequest>(
      "worker/analyze-request.json"
    );
    const response = readFixture<WorkerSuccess<unknown>>(
      "worker/analyze-response.json"
    );
    const fetchWorker = vi.fn(
      async () =>
        new Response(JSON.stringify(response), {
          headers: { "content-type": "application/json" },
          status: 200,
        })
    );
    vi.stubGlobal("fetch", fetchWorker);

    const result = await analyze({ url: "http://worker.test" }, request);

    expect(result.isOk()).toBe(true);

    if (result.isErr()) {
      throw new Error(result.error.message);
    }

    expect(fetchWorker).toHaveBeenCalledWith(
      "http://worker.test/analyze",
      expect.objectContaining({ method: "POST" })
    );
    expect(result.value.verdict).toBe("failed");
    expect(result.value.primaryMetric).toBe("http_req_duration");
    expect(result.value.findings[0]?.evidence[0]?.metricName).toBe(
      "http_req_duration"
    );
  });

  it("rejects missing or invalid worker URL before fetch", async () => {
    const request = readFixture<WorkerIngestRequest>(
      "worker/ingest-request.json"
    );
    const fetchWorker = vi.fn();
    vi.stubGlobal("fetch", fetchWorker);

    const missing = await ingest({}, request);
    const invalid = await ingest({ url: "file:///tmp/worker.sock" }, request);

    expect(missing.isErr()).toBe(true);
    expect(invalid.isErr()).toBe(true);

    if (missing.isOk() || invalid.isOk()) {
      throw new Error("invalid worker URLs must fail");
    }

    expect(missing.error).toEqual({
      code: "worker_url_invalid",
      kind: "config",
      message: "Worker URL is invalid",
    });
    expect(invalid.error).toEqual(missing.error);
    expect(fetchWorker).not.toHaveBeenCalled();
  });

  it("maps unavailable workers to safe API errors", async () => {
    const request = readFixture<WorkerIngestRequest>(
      "worker/ingest-request.json"
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        throw new Error(`connect ECONNREFUSED ${SECRET_URL}`);
      })
    );

    const result = await ingest({ url: SECRET_URL }, request);

    expect(result.isErr()).toBe(true);

    if (result.isOk()) {
      throw new Error("unavailable worker must fail");
    }

    expect(result.error).toEqual({
      code: "worker_unavailable",
      kind: "transport",
      message: "Worker is unavailable",
    });
    assertSafeError(result.error);
  });

  it("maps non-2xx worker status to a safe API error", async () => {
    const request = readFixture<WorkerIngestRequest>(
      "worker/ingest-request.json"
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response("raw secret payload Authorization: Bearer token", {
            headers: { "content-type": "text/plain" },
            status: 502,
          })
      )
    );

    const result = await ingest({ url: SECRET_URL }, request);

    expect(result.isErr()).toBe(true);

    if (result.isOk()) {
      throw new Error("non-2xx worker status must fail");
    }

    expect(result.error).toEqual({
      code: "worker_status",
      kind: "status",
      message: "Worker request failed",
    });
    assertSafeError(result.error);
  });

  it("sanitizes non-2xx worker error envelopes", async () => {
    const request = readFixture<WorkerIngestRequest>(
      "worker/ingest-request.json"
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              error: {
                code: "parse_error",
                detail: "raw secret payload Authorization: Bearer token",
                message: "artifact could not be parsed",
              },
              ok: false,
            }),
            {
              headers: { "content-type": "application/json" },
              status: 400,
            }
          )
      )
    );

    const result = await ingest({ url: SECRET_URL }, request);

    expect(result.isErr()).toBe(true);

    if (result.isOk()) {
      throw new Error("worker error envelope must fail");
    }

    expect(result.error).toEqual({
      code: "parse_error",
      kind: "worker",
      message: "artifact could not be parsed",
    });
    assertSafeError(result.error);
  });

  it("rejects invalid worker JSON", async () => {
    const request = readFixture<WorkerIngestRequest>(
      "worker/ingest-request.json"
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response("{", {
            headers: { "content-type": "application/json" },
            status: 200,
          })
      )
    );

    const result = await ingest({ url: "http://worker.test" }, request);

    expect(result.isErr()).toBe(true);

    if (result.isOk()) {
      throw new Error("invalid JSON must fail");
    }

    expect(result.error).toEqual({
      code: "worker_json_invalid",
      kind: "json",
      message: "Worker response JSON is invalid",
    });
  });

  it("rejects unexpected success content type", async () => {
    const request = readFixture<WorkerIngestRequest>(
      "worker/ingest-request.json"
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ ok: true, data: {} }), {
            headers: { "content-type": "text/plain" },
            status: 200,
          })
      )
    );

    const result = await ingest({ url: "http://worker.test" }, request);

    expect(result.isErr()).toBe(true);

    if (result.isOk()) {
      throw new Error("invalid content type must fail");
    }

    expect(result.error).toEqual({
      code: "worker_content_type_invalid",
      kind: "contentType",
      message: "Worker response content type is invalid",
    });
  });

  it("rejects worker envelopes missing ok", async () => {
    const request = readFixture<WorkerIngestRequest>(
      "worker/ingest-request.json"
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ data: {} }), {
            headers: { "content-type": "application/json" },
            status: 200,
          })
      )
    );

    const result = await ingest({ url: "http://worker.test" }, request);

    expect(result.isErr()).toBe(true);

    if (result.isOk()) {
      throw new Error("missing ok must fail");
    }

    expect(result.error).toEqual({
      code: "worker_schema_invalid",
      kind: "schema",
      message: "Worker response is invalid",
    });
  });

  it("rejects malformed success data", async () => {
    const request = readFixture<WorkerAnalysisRequest>(
      "worker/analyze-request.json"
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              data: { verdict: "failed" },
              ok: true,
            }),
            {
              headers: { "content-type": "application/json" },
              status: 200,
            }
          )
      )
    );

    const result = await analyze({ url: "http://worker.test" }, request);

    expect(result.isErr()).toBe(true);

    if (result.isOk()) {
      throw new Error("malformed success data must fail");
    }

    expect(result.error).toEqual({
      code: "worker_schema_invalid",
      kind: "schema",
      message: "Worker response is invalid",
    });
  });

  it("rejects malformed worker error payloads", async () => {
    const request = readFixture<WorkerIngestRequest>(
      "worker/ingest-request.json"
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              error: "raw secret payload Authorization: Bearer token",
              ok: false,
            }),
            {
              headers: { "content-type": "application/json" },
              status: 200,
            }
          )
      )
    );

    const result = await ingest({ url: SECRET_URL }, request);

    expect(result.isErr()).toBe(true);

    if (result.isOk()) {
      throw new Error("malformed worker error must fail");
    }

    expect(result.error).toEqual({
      code: "worker_schema_invalid",
      kind: "schema",
      message: "Worker response is invalid",
    });
    assertSafeError(result.error);
  });

  it("sanitizes valid worker error payloads", async () => {
    const request = readFixture<WorkerIngestRequest>(
      "worker/ingest-request.json"
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              error: {
                code: "parse_error",
                detail: "raw secret payload Authorization: Bearer token",
                message: "artifact could not be parsed",
              },
              ok: false,
            }),
            {
              headers: { "content-type": "application/json" },
              status: 200,
            }
          )
      )
    );

    const result = await ingest({ url: SECRET_URL }, request);

    expect(result.isErr()).toBe(true);

    if (result.isOk()) {
      throw new Error("worker error must fail");
    }

    expect(result.error).toEqual({
      code: "parse_error",
      kind: "worker",
      message: "artifact could not be parsed",
    });
    assertSafeError(result.error);
  });
});
