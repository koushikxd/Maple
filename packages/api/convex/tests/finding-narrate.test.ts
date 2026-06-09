import { makeFunctionReference } from "convex/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@/_generated/dataModel";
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
const structuredOutput = vi.hoisted(() => ({ name: "finding" }));
const outputObject = vi.hoisted(() => vi.fn(() => structuredOutput));

vi.mock("ai", () => ({ generateText, Output: { object: outputObject } }));
vi.mock("@ai-sdk/openai", () => ({ openai: (model: string) => model }));

const QUOTE = "p95 = 412ms";

const enrich = makeFunctionReference<
  "action",
  {
    result: AnalysisResult;
    packs: EvidencePack[];
  },
  AnalysisResult
>("report/finding-narrate:enrich");

const seedArgs = async (): Promise<{
  t: ReturnType<typeof createTest>;
  result: AnalysisResult;
  packs: EvidencePack[];
  metricId: Id<"metrics">;
}> => {
  const t = createTest();
  const owner = await seedUser(t);
  const projectId = await seedProject(owner.client, owner.user._id);
  const runId = await seedRun(owner.client, projectId, { name: "Candidate" });
  const metricId = await seedMetric(owner.client, projectId, runId, {
    name: "http_req_duration",
    stats: { count: 5, p50: 183.5, p95: 412, p99: 450, mean: 210 },
  });
  const evidence: AnalysisResult["evidence"] = [
    { kind: "metric", id: metricId, label: "Candidate p95 latency" },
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
    findings: [
      {
        metricId,
        type: "regression",
        severity: "high",
        title: "Owners endpoint p95 latency regression",
        summary: "Owners latency crossed the deterministic regression gate.",
        evidence,
      },
    ],
  };
  const packs: EvidencePack[] = [
    {
      verdict: "failed",
      summary: {
        headline: result.findings[0].title,
        body: result.findings[0].summary,
      },
      evidence: [
        {
          kind: "metric",
          id: metricId,
          label: "Candidate p95 latency",
          quote: QUOTE,
        },
      ],
      budget: {
        maxRefs: 8,
        maxCharsPerRef: 400,
        maxSeries: 4,
        maxPointsPerSeries: 20,
      },
    },
  ];

  return { t, result, packs, metricId };
};

afterEach(() => {
  vi.unstubAllEnvs();
  generateText.mockReset();
  outputObject.mockReset();
});

describe("finding enrichment action", () => {
  it("adds accepted analysis when citations match evidence quotes", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-test");
    generateText.mockResolvedValue({
      output: {
        meaning: "The owners latency signal is worth checking before release.",
        next: "Inspect the cited latency window first.",
        caveat: "This localizes the signal, it does not prove the root cause.",
        citations: [QUOTE],
      },
    });
    const { t, result, packs, metricId } = await seedArgs();

    const enriched = await t.action(enrich, { result, packs });

    expect(outputObject).toHaveBeenCalledWith({ schema: expect.any(Object) });
    expect(generateText).toHaveBeenCalledWith(
      expect.objectContaining({ output: structuredOutput })
    );
    expect(enriched.findings[0]?.analysis).toMatchObject({
      meaning: "The owners latency signal is worth checking before release.",
      next: "Inspect the cited latency window first.",
      caveat: "This localizes the signal, it does not prove the root cause.",
      citations: [
        {
          kind: "metric",
          id: metricId,
          label: "Candidate p95 latency",
        },
      ],
    });
  });

  it("omits analysis when quote validation fails", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-test");
    generateText.mockResolvedValue({
      output: {
        meaning: "The candidate p95 reached 999ms.",
        next: "Inspect the fabricated metric first.",
        caveat: null,
        citations: ["p95 = 999ms"],
      },
    });
    const { t, result, packs } = await seedArgs();

    const enriched = await t.action(enrich, { result, packs });

    expect(enriched.findings[0]?.analysis).toBeUndefined();
  });

  it("returns deterministic findings when the model call fails", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-test");
    generateText.mockRejectedValue(new Error("model unavailable"));
    const { t, result, packs } = await seedArgs();

    const enriched = await t.action(enrich, { result, packs });

    expect(enriched.findings).toEqual(result.findings);
  });

  it("skips model calls when no provider key is configured", async () => {
    const { t, result, packs } = await seedArgs();

    const enriched = await t.action(enrich, { result, packs });

    expect(generateText).not.toHaveBeenCalled();
    expect(enriched.findings).toEqual(result.findings);
  });
});
