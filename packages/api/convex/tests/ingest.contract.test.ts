import { describe, expect, it } from "vitest";
import { readFixture } from "../../tests/support/fixture";
import { k6Quickpizza, prometheusQueryRange } from "../fixtures/ingest.fixture";

type RunSource = "k6" | "jmeter" | "gatling" | "prometheus" | "otlp";
type MetricKind = "latency" | "throughput" | "errorRate" | "infra";
type ExtractKind = "text" | "json" | "log";

type Point = {
  t: number;
  v: number;
};

type Labels = {
  endpoint?: string;
  method?: string;
  service?: string;
  host?: string;
  extra?: Record<string, string>;
};

type Metric = {
  name: string;
  kind: MetricKind;
  unit: "ms" | "req/s" | "ratio" | "percent" | "bytes" | "count";
  labels: Labels;
  stats:
    | {
        count: number;
        p50?: number;
        p95?: number;
        p99?: number;
        mean?: number;
      }
    | {
        count: number;
        rate: number;
      }
    | {
        count: number;
        mean: number;
        max?: number;
      };
};

type Series = {
  metricIndex: number;
  index: number;
  points: readonly Point[];
};

type Extract = {
  kind: ExtractKind;
  text: string;
  lineStart?: number;
  lineEnd?: number;
  path?: string;
  index: number;
};

type IngestOutput = {
  run: {
    source: RunSource;
    name: string;
    startedAt: number;
    endedAt: number;
    summary: {
      durationMs: number;
      requestCount: number;
      errorRate: number;
      p95?: number;
    };
  };
  metrics: readonly Metric[];
  series: readonly Series[];
  extracts: readonly Extract[];
};

const assertFiniteNumber = (value: unknown) => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error("expected finite number");
  }
};

const assertPoint = (point: Point) => {
  assertFiniteNumber(point.t);
  assertFiniteNumber(point.v);
};

const assertMetric = (metric: Metric) => {
  if (metric.name.length === 0) {
    throw new Error("metric name must be present");
  }

  if (!["latency", "throughput", "errorRate", "infra"].includes(metric.kind)) {
    throw new Error("metric kind must be valid");
  }

  assertFiniteNumber(metric.stats.count);

  if (
    metric.kind === "latency" &&
    (metric.unit !== "ms" || !("p95" in metric.stats))
  ) {
    throw new Error("latency metric must carry latency stats");
  }

  if (
    metric.kind === "throughput" &&
    (metric.unit !== "req/s" || !("rate" in metric.stats))
  ) {
    throw new Error("throughput metric must carry rate stats");
  }

  if (
    metric.kind === "errorRate" &&
    (metric.unit !== "ratio" || !("rate" in metric.stats))
  ) {
    throw new Error("error-rate metric must carry rate stats");
  }

  if (metric.kind === "infra") {
    if (!["percent", "bytes", "count"].includes(metric.unit)) {
      throw new Error("infra metric unit must be supported");
    }

    if (!("mean" in metric.stats)) {
      throw new Error("infra metric must carry mean stats");
    }
  }
};

const assertIngestContract = (output: IngestOutput) => {
  if (
    !["k6", "jmeter", "gatling", "prometheus", "otlp"].includes(
      output.run.source
    )
  ) {
    throw new Error("run source must be valid");
  }

  if (
    output.run.name.length === 0 ||
    output.run.endedAt < output.run.startedAt
  ) {
    throw new Error("run envelope is invalid");
  }

  assertFiniteNumber(output.run.startedAt);
  assertFiniteNumber(output.run.endedAt);
  assertFiniteNumber(output.run.summary.durationMs);
  assertFiniteNumber(output.run.summary.requestCount);
  assertFiniteNumber(output.run.summary.errorRate);

  if (output.metrics.length === 0 || output.series.length === 0) {
    throw new Error("metrics and series must be present");
  }

  output.metrics.forEach(assertMetric);

  for (const chunk of output.series) {
    if (
      chunk.metricIndex < 0 ||
      chunk.metricIndex >= output.metrics.length ||
      chunk.points.length === 0 ||
      chunk.points.length > 256
    ) {
      throw new Error("series chunk is invalid or unbounded");
    }

    chunk.points.forEach(assertPoint);
  }

  if (output.extracts.length === 0 || output.extracts.length > 8) {
    throw new Error("extracts must be present and bounded");
  }

  for (const extract of output.extracts) {
    if (!["text", "json", "log"].includes(extract.kind)) {
      throw new Error("extract kind must be valid");
    }

    if (extract.text.length === 0 || extract.text.length > 2048) {
      throw new Error("extract text must be present and bounded");
    }

    assertFiniteNumber(extract.index);
  }
};

describe("Rust ingest output contract", () => {
  it("validates k6 serialized output against the API boundary shape", () => {
    const output = k6Quickpizza satisfies IngestOutput;

    assertIngestContract(output);
    expect(output.run.source).toBe("k6");
    expect(output.run.summary.requestCount).toBe(5);
    expect(output.metrics.map((metric) => metric.kind)).toEqual([
      "latency",
      "throughput",
      "errorRate",
    ]);
    expect(output.series.map((chunk) => chunk.metricIndex)).toEqual([0, 1, 2]);
    expect(
      output.extracts.some((extract) =>
        extract.text.includes("POST /api/pizza")
      )
    ).toBe(true);
  });

  it("validates Prometheus serialized output as consumable infra metrics", () => {
    const output = prometheusQueryRange satisfies IngestOutput;

    assertIngestContract(output);
    expect(output.run.source).toBe("prometheus");
    expect(output.metrics).toHaveLength(2);
    expect(output.metrics.every((metric) => metric.kind === "infra")).toBe(
      true
    );
    expect(output.series.every((chunk) => chunk.points.length === 4)).toBe(
      true
    );
    expect(output.metrics[0]?.labels.service).toBe("petclinic");
  });

  it("validates captured worker ingest fixtures against the API boundary shape", () => {
    const k6 = readFixture<WorkerSuccess<IngestOutput>>(
      "worker/ingest-k6-captured-response.json"
    );
    const prometheus = readFixture<WorkerSuccess<IngestOutput>>(
      "worker/ingest-prometheus-captured-response.json"
    );
    const normalized = readFixture<IngestOutput>("worker/normalized-run.json");

    expect(k6.ok).toBe(true);
    expect(prometheus.ok).toBe(true);
    assertIngestContract(k6.data);
    assertIngestContract(prometheus.data);
    assertIngestContract(normalized);
    expect(k6.data.run.name).toBe("k6-baseline.jsonl");
    expect(k6.data.run.summary.requestCount).toBeGreaterThanOrEqual(1000);
    expect(prometheus.data.run.name).toBe("prometheus-baseline.json");
    expect(
      prometheus.data.metrics.some((metric) => metric.unit === "bytes")
    ).toBe(true);
  });
});

type WorkerSuccess<T> = {
  ok: true;
  data: T;
};
