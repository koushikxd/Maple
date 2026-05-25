import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);
const ROOT = new URL("..", import.meta.url).pathname;

type Verdict = "passed" | "failed" | "inconclusive";
type Confidence = "high" | "medium" | "low";
type Severity = "low" | "medium" | "high" | "critical";
type FindingKind = "latency" | "throughput" | "errorRate" | "baseline";

type Evidence = {
  metricName: string;
  endpoint?: string;
  windowStart: number;
  windowEnd: number;
  candidateValue: number;
  baselineValue: number;
  label: string;
};

type AnalysisFinding = {
  kind: FindingKind;
  title: string;
  severity: Severity;
  metricName: string;
  candidateValue: number;
  baselineValue: number;
  effectSize: number;
  pValue?: number;
  reported?: {
    name: string;
    candidateValue: number;
    baselineValue: number;
  };
  evidence: Evidence[];
};

type ChangePoint = {
  timestamp: number;
  metricName: string;
  windowStart: number;
  windowEnd: number;
  beforeValue: number;
  afterValue: number;
  effectSize: number;
  score: number;
};

type Correlation = {
  metricName: string;
  relatedMetricName: string;
  windowStart: number;
  windowEnd: number;
  score: number;
  label: string;
};

type AnalysisOutput = {
  verdict: Verdict;
  confidence: Confidence;
  primaryMetric?: string;
  findings: AnalysisFinding[];
  changePoints: ChangePoint[];
  correlations: Correlation[];
  guard: {
    pValue: number;
    practicalEffect: number;
    minSamples: number;
    maxBaselineAgeMs: number;
  };
};

export const exportAnalysisFixture = async () => {
  const { stdout } = await exec(
    "cargo",
    [
      "run",
      "--quiet",
      "--manifest-path",
      "crates/Cargo.toml",
      "-p",
      "cruize-analysis",
      "--bin",
      "export",
    ],
    { cwd: ROOT }
  );

  return JSON.parse(stdout) as unknown;
};

export const assertAnalysisContract = (value: unknown): AnalysisOutput => {
  if (!isRecord(value)) {
    throw new Error("analysis output must be an object");
  }

  if (!isVerdict(value.verdict)) {
    throw new Error("analysis verdict must be valid");
  }

  if (!isConfidence(value.confidence)) {
    throw new Error("analysis confidence must be valid");
  }

  if (
    value.primaryMetric !== undefined &&
    typeof value.primaryMetric !== "string"
  ) {
    throw new Error("analysis primary metric must be a string when present");
  }

  if (!Array.isArray(value.findings)) {
    throw new Error("analysis findings must be an array");
  }

  if (!Array.isArray(value.changePoints)) {
    throw new Error("analysis change points must be an array");
  }

  if (!Array.isArray(value.correlations)) {
    throw new Error("analysis correlations must be an array");
  }

  assertGuard(value.guard);
  value.findings.forEach(assertFinding);
  value.changePoints.forEach(assertChangePoint);
  value.correlations.forEach(assertCorrelation);

  return value as AnalysisOutput;
};

const assertGuard = (value: unknown) => {
  if (!isRecord(value)) {
    throw new Error("analysis guard must be an object");
  }

  assertFiniteNumber(value.pValue, "guard p-value");
  assertFiniteNumber(value.practicalEffect, "guard practical effect");
  assertFiniteNumber(value.minSamples, "guard min samples");
  assertFiniteNumber(value.maxBaselineAgeMs, "guard max baseline age");
};

const assertFinding = (value: unknown) => {
  if (!isRecord(value)) {
    throw new Error("analysis finding must be an object");
  }

  if (!isFindingKind(value.kind)) {
    throw new Error("analysis finding kind must be valid");
  }

  if (!isSeverity(value.severity)) {
    throw new Error("analysis finding severity must be valid");
  }

  assertNonEmptyString(value.title, "finding title");
  assertNonEmptyString(value.metricName, "finding metric");
  assertFiniteNumber(value.candidateValue, "finding candidate value");
  assertFiniteNumber(value.baselineValue, "finding baseline value");
  assertFiniteNumber(value.effectSize, "finding effect size");

  if (value.pValue !== undefined) {
    assertFiniteNumber(value.pValue, "finding p-value");
  }

  if (value.reported !== undefined) {
    assertReported(value.reported);
  }

  if (!Array.isArray(value.evidence) || value.evidence.length === 0) {
    throw new Error("analysis finding evidence must be present");
  }

  value.evidence.forEach(assertEvidence);
};

const assertReported = (value: unknown) => {
  if (!isRecord(value)) {
    throw new Error("reported value must be an object");
  }

  assertNonEmptyString(value.name, "reported name");
  assertFiniteNumber(value.candidateValue, "reported candidate value");
  assertFiniteNumber(value.baselineValue, "reported baseline value");
};

const assertEvidence = (value: unknown) => {
  if (!isRecord(value)) {
    throw new Error("evidence must be an object");
  }

  assertNonEmptyString(value.metricName, "evidence metric");
  assertFiniteNumber(value.windowStart, "evidence window start");
  assertFiniteNumber(value.windowEnd, "evidence window end");
  assertFiniteNumber(value.candidateValue, "evidence candidate value");
  assertFiniteNumber(value.baselineValue, "evidence baseline value");
  assertNonEmptyString(value.label, "evidence label");

  if (
    value.endpoint !== undefined &&
    (typeof value.endpoint !== "string" || value.endpoint.length === 0)
  ) {
    throw new Error("evidence endpoint must be a non-empty string");
  }
};

const assertChangePoint = (value: unknown) => {
  if (!isRecord(value)) {
    throw new Error("change point must be an object");
  }

  assertFiniteNumber(value.timestamp, "change-point timestamp");
  assertNonEmptyString(value.metricName, "change-point metric");
  assertFiniteNumber(value.windowStart, "change-point window start");
  assertFiniteNumber(value.windowEnd, "change-point window end");
  assertFiniteNumber(value.beforeValue, "change-point before value");
  assertFiniteNumber(value.afterValue, "change-point after value");
  assertFiniteNumber(value.effectSize, "change-point effect size");
  assertFiniteNumber(value.score, "change-point score");
};

const assertCorrelation = (value: unknown) => {
  if (!isRecord(value)) {
    throw new Error("correlation must be an object");
  }

  assertNonEmptyString(value.metricName, "correlation metric");
  assertNonEmptyString(value.relatedMetricName, "correlation related metric");
  assertFiniteNumber(value.windowStart, "correlation window start");
  assertFiniteNumber(value.windowEnd, "correlation window end");
  assertFiniteNumber(value.score, "correlation score");
  assertNonEmptyString(value.label, "correlation label");
};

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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isVerdict = (value: unknown): value is Verdict =>
  value === "passed" || value === "failed" || value === "inconclusive";

const isConfidence = (value: unknown): value is Confidence =>
  value === "high" || value === "medium" || value === "low";

const isSeverity = (value: unknown): value is Severity =>
  value === "low" ||
  value === "medium" ||
  value === "high" ||
  value === "critical";

const isFindingKind = (value: unknown): value is FindingKind =>
  value === "latency" ||
  value === "throughput" ||
  value === "errorRate" ||
  value === "baseline";

const main = async () => {
  const output = assertAnalysisContract(await exportAnalysisFixture());

  if (
    output.verdict !== "failed" ||
    output.confidence !== "high" ||
    output.primaryMetric !== "http_req_duration"
  ) {
    throw new Error("analysis fixture verdict fields changed");
  }

  const primary = output.findings[0];

  if (!primary || primary.effectSize <= 0.1 || primary.evidence.length === 0) {
    throw new Error("analysis fixture evidence fields changed");
  }

  if (output.changePoints.length === 0 || output.correlations.length === 0) {
    throw new Error(
      "analysis fixture must include change-point and correlation evidence"
    );
  }

  console.log("checked Rust analysis output against API report boundary shape");
};

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
