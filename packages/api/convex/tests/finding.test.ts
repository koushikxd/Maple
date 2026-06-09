import { describe, expect, it } from "vitest";
import type { Id } from "@/_generated/dataModel";
import { type FindingNarration, validateFindingQuotes } from "@/report/finding";
import type { EvidencePack } from "@/report/pack";

const metricId = "metrics:candidate-latency" as Id<"metrics">;
const runId = "runs:candidate" as Id<"runs">;
const pack = {
  verdict: "failed",
  summary: {
    headline: "Owners endpoint p95 latency regression",
    body: "Owners latency crossed the deterministic regression gate.",
  },
  evidence: [
    {
      kind: "metric",
      id: metricId,
      label: "Candidate p95 latency",
      quote: "p95 = 412ms",
    },
    {
      kind: "run",
      id: runId,
      label: "Candidate run",
      quote: "run candidate started 2026-05-29T10:00:00.000Z",
    },
  ],
  budget: {
    maxRefs: 8,
    maxCharsPerRef: 400,
    maxSeries: 4,
    maxPointsPerSeries: 20,
  },
} satisfies EvidencePack;

const narration = {
  meaning: "The owners latency signal is worth checking before release.",
  next: "Inspect the cited owners latency metric window first.",
  caveat: "This localizes the signal, it does not prove the root cause.",
  citations: ["p95 = 412ms"],
} satisfies FindingNarration;

describe("validateFindingQuotes", () => {
  it("accepts grounded finding enrichment and maps citations to evidence chips", () => {
    const result = validateFindingQuotes(pack, narration, 42);

    expect(result).toEqual({
      accepted: true,
      data: {
        meaning: narration.meaning,
        next: narration.next,
        caveat: narration.caveat,
        citations: [
          {
            kind: "metric",
            id: metricId,
            label: "Candidate p95 latency",
          },
        ],
        generatedAt: 42,
      },
    });
  });

  it("rejects fabricated quote citations", () => {
    expect(
      validateFindingQuotes(
        pack,
        {
          ...narration,
          citations: ["p95 = 999ms"],
        },
        42
      )
    ).toEqual({ accepted: false });
  });
});
