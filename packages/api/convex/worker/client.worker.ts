import { type Infer, v } from "convex/values";
import { err, ok, type Result } from "neverthrow";
import type { IngestOutput } from "@/ingest";
import { assertIngestOutput } from "@/report/ingest.report";
import {
  errorStats,
  infraStats,
  labels,
  latencyStats,
  metricKind,
  point,
  runSource,
  throughputStats,
  verdict,
} from "@/tables/validators.table";

const TRAILING_SLASH = /\/$/;

export type WorkerConfig = {
  url?: string;
};

export type WorkerErrorKind =
  | "config"
  | "transport"
  | "status"
  | "contentType"
  | "json"
  | "schema"
  | "worker";

export type WorkerError = {
  kind: WorkerErrorKind;
  code: string;
  message: string;
};

export type WorkerErrorBody = {
  code: string;
  message: string;
  detail?: string;
};

export const workerFilePayload = v.object({
  kind: v.literal("url"),
  url: v.string(),
});

export type WorkerFilePayload = Infer<typeof workerFilePayload>;

export const workerInlinePayload = v.object({
  kind: v.union(v.literal("inline"), v.literal("fixture")),
  content: v.string(),
});

export type WorkerInlinePayload = Infer<typeof workerInlinePayload>;

export const workerIngestRequest = v.object({
  // Omit to let the worker detect the source from the artifact bytes.
  source: v.optional(runSource),
  name: v.string(),
  payload: v.union(workerFilePayload, workerInlinePayload),
});

export type WorkerIngestRequest = Infer<typeof workerIngestRequest>;

export type WorkerLabels = Record<string, unknown>;

export type WorkerStats = Record<string, unknown>;

export const workerStats = v.union(
  latencyStats,
  throughputStats,
  errorStats,
  infraStats
);

export const workerMetric = v.object({
  name: v.string(),
  kind: metricKind,
  unit: v.string(),
  labels,
  stats: workerStats,
});

export type WorkerMetric = Infer<typeof workerMetric>;

export const workerSeries = v.object({
  metricIndex: v.number(),
  index: v.number(),
  points: v.array(point),
});

export type WorkerPoint = Infer<typeof point>;
export type WorkerSeries = Infer<typeof workerSeries>;

export const workerNormalizedRun = v.object({
  runId: v.string(),
  source: runSource,
  startedAt: v.number(),
  endedAt: v.number(),
  metrics: v.array(workerMetric),
  series: v.array(workerSeries),
});

export type WorkerNormalizedRun = Infer<typeof workerNormalizedRun>;

export const workerAnalysisRequest = v.object({
  baselines: v.array(workerNormalizedRun),
  candidate: workerNormalizedRun,
});

export type WorkerAnalysisRequest = Infer<typeof workerAnalysisRequest>;

export const workerReportedValue = v.object({
  name: v.string(),
  candidateValue: v.number(),
  baselineValue: v.number(),
});

export type WorkerReportedValue = Infer<typeof workerReportedValue>;

export const workerEvidence = v.object({
  metricName: v.string(),
  endpoint: v.optional(v.string()),
  windowStart: v.number(),
  windowEnd: v.number(),
  candidateValue: v.number(),
  baselineValue: v.number(),
  label: v.string(),
});

export type WorkerEvidence = Infer<typeof workerEvidence>;

export const workerFinding = v.object({
  kind: v.union(
    v.literal("latency"),
    v.literal("throughput"),
    v.literal("errorRate"),
    v.literal("infra"),
    v.literal("baseline")
  ),
  title: v.string(),
  severity: v.union(
    v.literal("low"),
    v.literal("medium"),
    v.literal("high"),
    v.literal("critical")
  ),
  metricName: v.string(),
  candidateValue: v.number(),
  baselineValue: v.number(),
  effectSize: v.number(),
  pValue: v.optional(v.number()),
  reported: v.optional(workerReportedValue),
  evidence: v.array(workerEvidence),
});

export type WorkerFinding = Infer<typeof workerFinding>;

export const workerChangePoint = v.object({
  timestamp: v.number(),
  metricName: v.string(),
  windowStart: v.number(),
  windowEnd: v.number(),
  beforeValue: v.number(),
  afterValue: v.number(),
  effectSize: v.number(),
  score: v.number(),
});

export type WorkerChangePoint = Infer<typeof workerChangePoint>;

export const workerCorrelation = v.object({
  metricName: v.string(),
  relatedMetricName: v.string(),
  windowStart: v.number(),
  windowEnd: v.number(),
  score: v.number(),
  label: v.string(),
});

export type WorkerCorrelation = Infer<typeof workerCorrelation>;

export const workerGuard = v.object({
  pValue: v.number(),
  practicalEffect: v.number(),
  minSamples: v.number(),
  maxBaselineAgeMs: v.number(),
});

export type WorkerGuard = Infer<typeof workerGuard>;

export const workerAnalysisOutput = v.object({
  verdict,
  confidence: v.union(v.literal("high"), v.literal("medium"), v.literal("low")),
  primaryMetric: v.optional(v.string()),
  findings: v.array(workerFinding),
  changePoints: v.array(workerChangePoint),
  correlations: v.array(workerCorrelation),
  guard: workerGuard,
});

export type WorkerAnalysisOutput = Infer<typeof workerAnalysisOutput>;

type WorkerPath = "analyze" | "ingest";

export type WorkerHealth = {
  ok: true;
  status: "ready";
};

const error = (
  kind: WorkerErrorKind,
  code: string,
  message: string
): WorkerError => ({
  kind,
  code,
  message,
});

const getUrl = (
  cfg: WorkerConfig,
  path: "health" | WorkerPath
): Result<string, WorkerError> => {
  if (cfg.url === undefined || cfg.url.trim().length === 0) {
    return err(error("config", "worker_url_invalid", "Worker URL is invalid"));
  }

  try {
    const url = new URL(cfg.url);

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return err(
        error("config", "worker_url_invalid", "Worker URL is invalid")
      );
    }

    url.pathname = `${url.pathname.replace(TRAILING_SLASH, "")}/${path}`;
    url.search = "";
    url.hash = "";

    return ok(url.toString());
  } catch {
    return err(error("config", "worker_url_invalid", "Worker URL is invalid"));
  }
};

const isJsonResponse = (response: Response) =>
  response.headers.get("content-type")?.includes("application/json") ?? false;

const readJson = async (
  response: Response
): Promise<Result<unknown, WorkerError>> => {
  if (!isJsonResponse(response)) {
    return err(
      error(
        "contentType",
        "worker_content_type_invalid",
        "Worker response content type is invalid"
      )
    );
  }

  try {
    return ok((await response.json()) as unknown);
  } catch {
    return err(
      error("json", "worker_json_invalid", "Worker response JSON is invalid")
    );
  }
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const assertFiniteNumber = (value: unknown, label: string) => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${label} must be finite`);
  }
};

const assertNonEmptyString = (value: unknown, label: string) => {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${label} must be present`);
  }
};

const assertOptionalString = (value: unknown, label: string) => {
  if (value !== undefined && typeof value !== "string") {
    throw new Error(`${label} must be a string`);
  }
};

const assertStringValue = (
  value: unknown,
  values: readonly string[],
  label: string
) => {
  if (typeof value !== "string" || !values.includes(value)) {
    throw new Error(`${label} must be valid`);
  }
};

const isWorkerErrorBody = (value: unknown): value is WorkerErrorBody =>
  isRecord(value) &&
  typeof value.code === "string" &&
  value.code.length > 0 &&
  typeof value.message === "string" &&
  value.message.length > 0 &&
  (value.detail === undefined || typeof value.detail === "string");

const assertEnvelope = <T>(
  value: unknown,
  assertData: (data: unknown) => T
): Result<T, WorkerError> => {
  if (!isRecord(value) || typeof value.ok !== "boolean") {
    return err(
      error("schema", "worker_schema_invalid", "Worker response is invalid")
    );
  }

  if (!value.ok) {
    if (!isWorkerErrorBody(value.error)) {
      return err(
        error("schema", "worker_schema_invalid", "Worker response is invalid")
      );
    }

    return err(error("worker", value.error.code, value.error.message));
  }

  if (!("data" in value)) {
    return err(
      error("schema", "worker_schema_invalid", "Worker response is invalid")
    );
  }

  try {
    return ok(assertData(value.data));
  } catch {
    return err(
      error("schema", "worker_schema_invalid", "Worker response is invalid")
    );
  }
};

const assertErrorEnvelope = (
  value: unknown
): Result<WorkerError, WorkerError> => {
  if (!isRecord(value) || value.ok !== false) {
    return err(error("status", "worker_status", "Worker request failed"));
  }

  if (!isWorkerErrorBody(value.error)) {
    return err(
      error("schema", "worker_schema_invalid", "Worker response is invalid")
    );
  }

  return ok(error("worker", value.error.code, value.error.message));
};

const assertIngestData = (data: unknown): IngestOutput => {
  assertIngestOutput(data as IngestOutput);

  return data as IngestOutput;
};

const assertGuard = (value: unknown) => {
  if (!isRecord(value)) {
    throw new Error("guard must be an object");
  }

  assertFiniteNumber(value.pValue, "guard pValue");
  assertFiniteNumber(value.practicalEffect, "guard practicalEffect");
  assertFiniteNumber(value.minSamples, "guard minSamples");
  assertFiniteNumber(value.maxBaselineAgeMs, "guard maxBaselineAgeMs");
};

const assertEvidence = (value: unknown) => {
  if (!isRecord(value)) {
    throw new Error("evidence must be an object");
  }

  assertNonEmptyString(value.metricName, "evidence metricName");
  assertOptionalString(value.endpoint, "evidence endpoint");
  assertFiniteNumber(value.windowStart, "evidence windowStart");
  assertFiniteNumber(value.windowEnd, "evidence windowEnd");
  assertFiniteNumber(value.candidateValue, "evidence candidateValue");
  assertFiniteNumber(value.baselineValue, "evidence baselineValue");
  assertNonEmptyString(value.label, "evidence label");
};

const assertReported = (value: unknown) => {
  if (!isRecord(value)) {
    throw new Error("reported must be an object");
  }

  assertNonEmptyString(value.name, "reported name");
  assertFiniteNumber(value.candidateValue, "reported candidateValue");
  assertFiniteNumber(value.baselineValue, "reported baselineValue");
};

const assertFinding = (value: unknown) => {
  if (!isRecord(value)) {
    throw new Error("finding must be an object");
  }

  assertStringValue(
    value.kind,
    ["latency", "throughput", "errorRate", "infra", "baseline"],
    "finding kind"
  );
  assertStringValue(
    value.severity,
    ["low", "medium", "high", "critical"],
    "finding severity"
  );
  assertNonEmptyString(value.title, "finding title");
  assertNonEmptyString(value.metricName, "finding metricName");
  assertFiniteNumber(value.candidateValue, "finding candidateValue");
  assertFiniteNumber(value.baselineValue, "finding baselineValue");
  assertFiniteNumber(value.effectSize, "finding effectSize");

  if (value.pValue !== undefined) {
    assertFiniteNumber(value.pValue, "finding pValue");
  }

  if (value.reported !== undefined) {
    assertReported(value.reported);
  }

  if (!Array.isArray(value.evidence) || value.evidence.length === 0) {
    throw new Error("finding evidence must be present");
  }

  value.evidence.forEach(assertEvidence);
};

const assertChangePoint = (value: unknown) => {
  if (!isRecord(value)) {
    throw new Error("change point must be an object");
  }

  assertFiniteNumber(value.timestamp, "change point timestamp");
  assertNonEmptyString(value.metricName, "change point metricName");
  assertFiniteNumber(value.windowStart, "change point windowStart");
  assertFiniteNumber(value.windowEnd, "change point windowEnd");
  assertFiniteNumber(value.beforeValue, "change point beforeValue");
  assertFiniteNumber(value.afterValue, "change point afterValue");
  assertFiniteNumber(value.effectSize, "change point effectSize");
  assertFiniteNumber(value.score, "change point score");
};

const assertCorrelation = (value: unknown) => {
  if (!isRecord(value)) {
    throw new Error("correlation must be an object");
  }

  assertNonEmptyString(value.metricName, "correlation metricName");
  assertNonEmptyString(
    value.relatedMetricName,
    "correlation relatedMetricName"
  );
  assertFiniteNumber(value.windowStart, "correlation windowStart");
  assertFiniteNumber(value.windowEnd, "correlation windowEnd");
  assertFiniteNumber(value.score, "correlation score");
  assertNonEmptyString(value.label, "correlation label");
};

const assertAnalysisData = (data: unknown): WorkerAnalysisOutput => {
  if (!isRecord(data)) {
    throw new Error("analysis output must be an object");
  }

  assertStringValue(
    data.verdict,
    ["passed", "failed", "inconclusive"],
    "analysis verdict"
  );
  assertStringValue(data.confidence, ["high", "medium", "low"], "confidence");
  assertOptionalString(data.primaryMetric, "primaryMetric");

  if (!Array.isArray(data.findings)) {
    throw new Error("analysis findings must be an array");
  }

  if (!Array.isArray(data.changePoints)) {
    throw new Error("analysis changePoints must be an array");
  }

  if (!Array.isArray(data.correlations)) {
    throw new Error("analysis correlations must be an array");
  }

  assertGuard(data.guard);
  data.findings.forEach(assertFinding);
  data.changePoints.forEach(assertChangePoint);
  data.correlations.forEach(assertCorrelation);

  return data as WorkerAnalysisOutput;
};

const assertHealth = (value: unknown): Result<WorkerHealth, WorkerError> => {
  if (!isRecord(value) || value.ok !== true || value.status !== "ready") {
    return err(
      error("schema", "worker_schema_invalid", "Worker response is invalid")
    );
  }

  return ok(value as WorkerHealth);
};

export const health = async (
  cfg: WorkerConfig
): Promise<Result<WorkerHealth, WorkerError>> => {
  const url = getUrl(cfg, "health");

  if (url.isErr()) {
    return err(url.error);
  }

  let response: Response;

  try {
    response = await fetch(url.value, { method: "GET" });
  } catch {
    return err(
      error("transport", "worker_unavailable", "Worker is unavailable")
    );
  }

  const body = await readJson(response);

  if (body.isErr()) {
    return err(body.error);
  }

  return assertHealth(body.value);
};

const post = async <T>(
  cfg: WorkerConfig,
  path: WorkerPath,
  request: unknown,
  assertData: (data: unknown) => T
): Promise<Result<T, WorkerError>> => {
  const url = getUrl(cfg, path);

  if (url.isErr()) {
    return err(url.error);
  }

  let response: Response;

  try {
    response = await fetch(url.value, {
      body: JSON.stringify(request),
      headers: { "content-type": "application/json" },
      method: "POST",
    });
  } catch {
    return err(
      error("transport", "worker_unavailable", "Worker is unavailable")
    );
  }

  if (!response.ok) {
    const body = await readJson(response);

    if (body.isErr()) {
      return err(error("status", "worker_status", "Worker request failed"));
    }

    const workerError = assertErrorEnvelope(body.value);

    if (workerError.isErr()) {
      return err(workerError.error);
    }

    return err(workerError.value);
  }

  const body = await readJson(response);

  if (body.isErr()) {
    return err(body.error);
  }

  return assertEnvelope(body.value, assertData);
};

export const ingest = async (
  cfg: WorkerConfig,
  request: WorkerIngestRequest
): Promise<Result<IngestOutput, WorkerError>> =>
  await post(cfg, "ingest", request, assertIngestData);

export const analyze = async (
  cfg: WorkerConfig,
  request: WorkerAnalysisRequest
): Promise<Result<WorkerAnalysisOutput, WorkerError>> =>
  await post(cfg, "analyze", request, assertAnalysisData);
