import { describe, expect, it } from "vitest";
import type { Id } from "@/_generated/dataModel";
import { latencyRegressionReport } from "@/fixtures/report.fixture";
import { applyAgentData, withFallbackStep } from "@/report/apply.report";
import type { Narration } from "@/report/quote";
import type { AnalysisResult } from "@/report/validators.report";

const base = latencyRegressionReport as AnalysisResult;

const writeStep: AnalysisResult["steps"][number] = {
  agent: "lead",
  kind: "stage",
  status: "succeeded",
  title: "Wrote ready report",
  summary: "Persisted the report, findings, and trace steps.",
  evidence: [
    {
      kind: "report",
      id: "reports:generated" as Id<"reports">,
      label: "Generated report",
    },
  ],
};

const withWriteStep: AnalysisResult = {
  ...base,
  steps: [...base.steps.slice(0, -1), writeStep],
};

const stepTitles = (result: AnalysisResult) =>
  result.steps.map((step) => step.title);

describe("applyAgentData", () => {
  it("merges narration summary and recommendation, inserts a challenge step, and leaves deterministic fields untouched", () => {
    const narration: Narration = {
      citations: ["p99 = 205.70ms"],
      summary: {
        headline: "Agent reviewed the cited regression",
        body: "Narrative grounded in the stored latency metric.",
      },
      recommendation: {
        title: "Review owners query path",
        body: "Inspect the owners endpoint query pattern first.",
      },
      challenge: {
        title: "Checked deterministic authority",
        summary: "Treated the Rust output as authoritative.",
      },
    };

    const result = applyAgentData(base, narration);

    expect(result.summary).toEqual(narration.summary);
    expect(result.recommendation).toEqual(narration.recommendation);
    expect(result.verdict).toBe(base.verdict);
    expect(result.findings).toEqual(base.findings);
    expect(result.evidence).toEqual(base.evidence);
    expect(stepTitles(result)).toContain("Checked deterministic authority");
  });

  it("keeps deterministic summary and recommendation when narration omits them", () => {
    const result = applyAgentData(base, {
      citations: ["p99 = 205.70ms"],
    });

    expect(result.summary).toEqual(base.summary);
    expect(result.recommendation).toEqual(base.recommendation);
    expect(stepTitles(result)).toContain("Reviewed report agent output");
  });

  it("inserts the challenge step before the structural write step", () => {
    const result = applyAgentData(withWriteStep, {
      citations: ["p99 = 205.70ms"],
      challenge: {
        title: "Checked deterministic authority",
        summary: "The agent kept the deterministic write step last.",
      },
    });

    expect(stepTitles(result).slice(-2)).toEqual([
      "Checked deterministic authority",
      "Wrote ready report",
    ]);
  });
});

describe("withFallbackStep", () => {
  it("appends the skipped-narration challenge without touching deterministic fields", () => {
    const result = withFallbackStep(base);

    expect(result.summary).toEqual(base.summary);
    expect(result.verdict).toBe(base.verdict);
    expect(result.findings).toEqual(base.findings);
    expect(stepTitles(result)).toContain("Skipped report agent narration");
  });

  it("keeps the structural write step last when present", () => {
    const result = withFallbackStep(withWriteStep);

    expect(stepTitles(result).slice(-2)).toEqual([
      "Skipped report agent narration",
      "Wrote ready report",
    ]);
  });
});
