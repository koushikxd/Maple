import type { Narration } from "./quote";
import type { AnalysisResult } from "./validators.report";

const MAX_CONTEXT_EVIDENCE = 8;

type Step = AnalysisResult["steps"][number];
type Challenge = NonNullable<Narration["challenge"]>;

export const applyAgentData = (
  result: AnalysisResult,
  data: Narration
): AnalysisResult => ({
  ...result,
  ...(data.summary === undefined ? {} : { summary: data.summary }),
  ...(data.recommendation === undefined
    ? {}
    : { recommendation: data.recommendation }),
  steps: insertChallengeStep(result, getChallenge(data)),
});

export const withFallbackStep = (result: AnalysisResult): AnalysisResult => ({
  ...result,
  steps: insertChallengeStep(result, {
    summary:
      "No report agent provider is configured; deterministic report output was preserved.",
    title: "Skipped report agent narration",
  }),
});

const getChallenge = (data: Narration): Challenge =>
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

const insertChallengeStep = (result: AnalysisResult, challenge: Challenge) => {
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
