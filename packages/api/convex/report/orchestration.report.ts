import type { AnalysisResult } from "@/reports";

const URL_ENV = "CRUIZE_MASTRA_REPORT_URL";
const KEY_ENV = "CRUIZE_MASTRA_REPORT_KEY";
const MAX_CONTEXT_EVIDENCE = 8;
const MAX_CONTEXT_CHARS = 4000;
const MAX_RESPONSE_CHARS = 2048;

type Evidence = AnalysisResult["evidence"][number];
type Summary = AnalysisResult["summary"];
type Recommendation = NonNullable<AnalysisResult["recommendation"]>;
type Step = AnalysisResult["steps"][number];

type Config = {
  key: string;
  url: string;
};

type Context = {
  evidence: Evidence[];
  summary: Summary;
  recommendation?: Recommendation;
  verdict: AnalysisResult["verdict"];
};

type AgentData = {
  challenge?: {
    summary: string;
    title: string;
  };
  recommendation?: Recommendation;
  summary?: Summary;
};

const BLOCKED_TERMS = [
  "authorization",
  "cookie",
  "raw",
  "secret",
  "token",
  "user-agent",
] as const;
const DETERMINISTIC_KEYS = [
  "evidence",
  "findings",
  "metrics",
  "title",
  "verdict",
] as const;

export const orchestrateReport = async (
  result: AnalysisResult
): Promise<AnalysisResult> => {
  const config = getConfig();

  if (!config) {
    return withFallbackStep(result);
  }

  const response = await callProvider(config, getContext(result));

  if (!response) {
    return withFallbackStep(result);
  }

  return applyAgentData(result, response);
};

const getConfig = (): Config | null => {
  const url = process.env[URL_ENV]?.trim();
  const key = process.env[KEY_ENV]?.trim();

  if (!(url && key)) {
    return null;
  }

  if (!isHttpUrl(url)) {
    return null;
  }

  return { url, key };
};

const isHttpUrl = (value: string) => {
  try {
    const url = new URL(value);

    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

const getContext = (result: AnalysisResult): Context => ({
  verdict: result.verdict,
  summary: result.summary,
  ...(result.recommendation === undefined
    ? {}
    : { recommendation: result.recommendation }),
  evidence: result.evidence.slice(0, MAX_CONTEXT_EVIDENCE),
});

const callProvider = async (
  config: Config,
  context: Context
): Promise<AgentData | null> => {
  let response: Response;

  try {
    response = await fetch(config.url, {
      body: JSON.stringify({
        context: safeContext(context),
        prompt:
          "Narrate and challenge the stored report evidence. Do not compute metrics, verdicts, evidence ids, or canonical values.",
      }),
      headers: {
        authorization: `Bearer ${config.key}`,
        "content-type": "application/json",
      },
      method: "POST",
    });
  } catch {
    return null;
  }

  if (!response.ok) {
    return null;
  }

  const text = await response.text();

  if (text.length > MAX_RESPONSE_CHARS) {
    return null;
  }

  return parseProvider(text);
};

const parseProvider = (text: string): AgentData | null => {
  let parsed: unknown;

  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return null;
  }

  if (!isProviderResponse(parsed)) {
    return null;
  }

  if (!parsed.ok) {
    return null;
  }

  return parsed.data;
};

const isProviderResponse = (
  value: unknown
): value is { ok: false } | { ok: true; data: AgentData } => {
  if (!value || typeof value !== "object") {
    return false;
  }

  const record = value as { data?: unknown; ok?: unknown };

  if (record.ok === false) {
    return true;
  }

  return record.ok === true && isAgentData(record.data);
};

const isAgentData = (value: unknown): value is AgentData => {
  if (!value || typeof value !== "object") {
    return false;
  }

  const record = value as {
    challenge?: unknown;
    recommendation?: unknown;
    summary?: unknown;
  };

  return (
    !DETERMINISTIC_KEYS.some((key) => key in record) &&
    isOptionalSummary(record.summary) &&
    isOptionalRecommendation(record.recommendation) &&
    isOptionalChallenge(record.challenge)
  );
};

const isOptionalSummary = (value: unknown): value is Summary | undefined =>
  value === undefined ||
  (isRecord(value) && isSafeText(value.headline) && isSafeText(value.body));

const isOptionalRecommendation = (
  value: unknown
): value is Recommendation | undefined =>
  value === undefined ||
  (isRecord(value) && isSafeText(value.title) && isSafeText(value.body));

const isOptionalChallenge = (value: unknown): value is AgentData["challenge"] =>
  value === undefined ||
  (isRecord(value) && isSafeText(value.title) && isSafeText(value.summary));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object";

const isSafeText = (value: unknown): value is string =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  !BLOCKED_TERMS.some((term) => value.toLocaleLowerCase().includes(term));

const applyAgentData = (
  result: AnalysisResult,
  data: AgentData
): AnalysisResult => ({
  ...result,
  ...(data.summary === undefined ? {} : { summary: data.summary }),
  ...(data.recommendation === undefined
    ? {}
    : { recommendation: data.recommendation }),
  steps: insertChallengeStep(result, getChallenge(data)),
});

const withFallbackStep = (result: AnalysisResult): AnalysisResult => ({
  ...result,
  steps: insertChallengeStep(result, {
    summary:
      "No report agent provider is configured; deterministic report output was preserved.",
    title: "Skipped report agent narration",
  }),
});

const getChallenge = (data: AgentData) =>
  data.challenge ?? {
    summary:
      "Report agent returned no accepted challenge; deterministic report output was preserved.",
    title: "Reviewed report agent output",
  };

const isWriteStep = (step: Step | undefined): step is Step =>
  step !== undefined &&
  step.agent === "lead" &&
  step.kind === "stage" &&
  step.status === "succeeded" &&
  step.evidence.some((item) => item.kind === "report");

const insertChallengeStep = (
  result: AnalysisResult,
  challenge: NonNullable<AgentData["challenge"]>
) => {
  const write = result.steps.at(-1);
  const hasWrite = isWriteStep(write);
  const head = hasWrite ? result.steps.slice(0, -1) : result.steps;
  const tail = hasWrite ? [write] : [];
  const evidence = result.evidence.slice(0, MAX_CONTEXT_EVIDENCE);
  const step: Step = {
    agent: "skeptic",
    kind: "challenge",
    status: "succeeded",
    title: challenge.title,
    summary: challenge.summary,
    evidence:
      evidence.length === 0 ? (result.steps[0]?.evidence ?? []) : evidence,
  };

  return [...head, step, ...tail];
};

const safeContext = (context: Context) => {
  const text = JSON.stringify(context);

  return text.length <= MAX_CONTEXT_CHARS
    ? context
    : {
        ...context,
        evidence: context.evidence.slice(0, 2),
      };
};
