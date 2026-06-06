import { afterEach, describe, expect, it, vi } from "vitest";
import { internal } from "@/_generated/api";
import type { EvidencePack } from "@/report/pack";
import type { AnalysisResult } from "@/report/validators.report";
import {
  createTest,
  seedMetric,
  seedProject,
  seedRun,
  seedUser,
} from "./harness.helper";

const generateText = vi.hoisted(() => vi.fn());
const structuredOutput = vi.hoisted(() => ({ name: "narration" }));
const outputObject = vi.hoisted(() => vi.fn(() => structuredOutput));

vi.mock("ai", () => ({ generateText, Output: { object: outputObject } }));
vi.mock("@ai-sdk/openai", () => ({ openai: (model: string) => model }));

const QUOTE = "p99 = 205.70ms";

type Narrated = {
  result: AnalysisResult;
  pack: EvidencePack;
};

const seedNarrated = async (): Promise<{
  t: ReturnType<typeof createTest>;
  args: Narrated;
}> => {
  const t = createTest();
  const owner = await seedUser(t);
  const projectId = await seedProject(owner.client, owner.user._id);
  const runId = await seedRun(owner.client, projectId, { name: "Candidate" });
  const metricId = await seedMetric(owner.client, projectId, runId, {
    name: "http_req_duration",
    stats: { count: 5, p50: 183.5, p95: 191.3, p99: 205.7, mean: 180.1 },
  });

  const evidence: AnalysisResult["evidence"] = [
    { kind: "run", id: runId, label: "Candidate run" },
    { kind: "metric", id: metricId, label: "Candidate p99" },
  ];
  const result: AnalysisResult = {
    verdict: "failed",
    title: "Candidate regressed",
    summary: {
      headline: "Candidate regressed against baseline",
      body: "Deterministic analysis returned failed.",
    },
    evidence,
    recommendation: {
      title: "Inspect owners query",
      body: "Review the owners endpoint before changing limits.",
    },
    steps: [
      {
        agent: "lead",
        kind: "stage",
        status: "succeeded",
        title: "Mapped deterministic output",
        summary: "Mapped worker findings into cited report rows.",
        evidence,
      },
    ],
    findings: [],
  };
  const pack: EvidencePack = {
    verdict: "failed",
    summary: result.summary,
    recommendation: result.recommendation,
    evidence: [
      {
        kind: "metric",
        id: metricId,
        label: "Candidate p99",
        quote: QUOTE,
      },
    ],
    budget: {
      maxRefs: 8,
      maxCharsPerRef: 400,
      maxSeries: 4,
      maxPointsPerSeries: 20,
    },
  };

  return { t, args: { result, pack } };
};

const stepTitles = (narrated: AnalysisResult) =>
  narrated.steps.map((step) => step.title);

afterEach(() => {
  vi.unstubAllEnvs();
  generateText.mockReset();
  outputObject.mockReset();
});

describe("narrate action", () => {
  it("returns the deterministic fallback when no model key is configured", async () => {
    const { t, args } = await seedNarrated();

    const narrated = await t.action(internal.report.narrate.narrate, args);

    expect(generateText).not.toHaveBeenCalled();
    expect(narrated.summary).toEqual(args.result.summary);
    expect(stepTitles(narrated)).toContain("Skipped report agent narration");
  });

  it("applies grounded narration whose citations are verbatim", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-test");
    generateText.mockResolvedValue({
      output: {
        citations: [QUOTE],
        summary: {
          headline: "Agent reviewed the cited regression",
          body: "Grounded in the stored latency metric.",
        },
        challenge: {
          title: "Checked deterministic authority",
          summary: "Treated the Rust output as authoritative.",
        },
      },
    });
    const { t, args } = await seedNarrated();

    const narrated = await t.action(internal.report.narrate.narrate, args);

    expect(outputObject).toHaveBeenCalledWith({ schema: expect.any(Object) });
    expect(generateText).toHaveBeenCalledWith(
      expect.objectContaining({ output: structuredOutput })
    );
    expect(narrated.summary.headline).toBe(
      "Agent reviewed the cited regression"
    );
    expect(narrated.verdict).toBe(args.result.verdict);
    expect(stepTitles(narrated)).toContain("Checked deterministic authority");
  });

  it("falls back when the model fabricates a citation", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-test");
    generateText.mockResolvedValue({
      output: {
        citations: ["p99 = 999ms"],
        summary: {
          headline: "Agent fabricated a number",
          body: "The candidate p99 was 999ms.",
        },
      },
    });
    const { t, args } = await seedNarrated();

    const narrated = await t.action(internal.report.narrate.narrate, args);

    expect(narrated.summary).toEqual(args.result.summary);
    expect(stepTitles(narrated)).toContain("Skipped report agent narration");
  });

  it("falls back without throwing when the model call rejects", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-test");
    generateText.mockRejectedValue(new Error("model unavailable"));
    const { t, args } = await seedNarrated();

    const narrated = await t.action(internal.report.narrate.narrate, args);

    expect(narrated.summary).toEqual(args.result.summary);
    expect(stepTitles(narrated)).toContain("Skipped report agent narration");
  });
});
