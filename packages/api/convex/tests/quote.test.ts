import { describe, expect, it } from "vitest";
import type { Id } from "@/_generated/dataModel";
import type { EvidencePack } from "@/report/pack";
import { validateQuotes } from "@/report/quote";

const pack = {
  verdict: "failed",
  summary: {
    headline: "Candidate regressed",
    body: "Latency moved beyond the baseline.",
  },
  evidence: [
    {
      id: "metric-1" as Id<"metrics">,
      kind: "metric",
      label: "Candidate p99",
      quote: "p99 = 180ms @ 2026-05-28T14:00Z",
    },
  ],
  budget: {
    maxCharsPerRef: 400,
    maxRefs: 8,
    maxSeries: 4,
    maxPointsPerSeries: 20,
  },
} satisfies EvidencePack;

describe("validateQuotes", () => {
  it("accepts verbatim citations and rejects reworded numbers", () => {
    expect(
      validateQuotes(pack, {
        citations: ["p99 = 180ms @ 2026-05-28T14:00Z"],
        summary: {
          headline: "Candidate regressed",
          body: "p99 = 180ms @ 2026-05-28T14:00Z",
        },
      }).accepted
    ).toBe(true);

    expect(
      validateQuotes(pack, {
        citations: ["p99 = 180 milliseconds @ 2026-05-28T14:00Z"],
        summary: {
          headline: "Candidate regressed",
          body: "p99 = 180 milliseconds @ 2026-05-28T14:00Z",
        },
      }).accepted
    ).toBe(false);
  });

  it("rejects bare-token matches inside larger numbers", () => {
    const tokenPack = {
      ...pack,
      evidence: [
        {
          ...pack.evidence[0],
          quote: "p99 = 1180ms @ 2026-05-28T14:00Z",
        },
      ],
    } satisfies EvidencePack;

    expect(
      validateQuotes(tokenPack, {
        citations: ["180"],
        summary: {
          headline: "Candidate regressed",
          body: "The candidate reached 180ms.",
        },
      }).accepted
    ).toBe(false);
  });

  it("rejects citations absent from the evidence pack", () => {
    expect(
      validateQuotes(pack, {
        citations: ["p95 = 220ms @ 2026-05-28T14:00Z"],
        summary: {
          headline: "Candidate regressed",
          body: "p95 = 220ms @ 2026-05-28T14:00Z",
        },
      }).accepted
    ).toBe(false);
  });

  it("rejects multi-citation narration when one citation fails", () => {
    expect(
      validateQuotes(pack, {
        citations: [
          "p99 = 180ms @ 2026-05-28T14:00Z",
          "p95 = 220ms @ 2026-05-28T14:00Z",
        ],
        summary: {
          headline: "Candidate regressed",
          body: "p99 = 180ms @ 2026-05-28T14:00Z and p95 = 220ms @ 2026-05-28T14:00Z",
        },
      }).accepted
    ).toBe(false);
  });

  it("rejects evidence-bearing narration with no citations", () => {
    expect(
      validateQuotes(pack, {
        citations: [],
        summary: {
          headline: "Candidate regressed",
          body: "The candidate regression should cite its evidence.",
        },
      }).accepted
    ).toBe(false);
  });

  it("requires citations to match whitespace, normalization, and case exactly", () => {
    const exactPack = {
      ...pack,
      evidence: [
        {
          ...pack.evidence[0],
          quote: "Café p99 = 180ms",
        },
      ],
    } satisfies EvidencePack;

    expect(
      validateQuotes(exactPack, {
        citations: ["Café p99 = 180ms "],
        summary: {
          headline: "Candidate regressed",
          body: "Café p99 = 180ms ",
        },
      }).accepted
    ).toBe(false);
    expect(
      validateQuotes(exactPack, {
        citations: ["Cafe\u0301 p99 = 180ms"],
        summary: {
          headline: "Candidate regressed",
          body: "Cafe\u0301 p99 = 180ms",
        },
      }).accepted
    ).toBe(false);
    expect(
      validateQuotes(exactPack, {
        citations: ["café p99 = 180ms"],
        summary: {
          headline: "Candidate regressed",
          body: "café p99 = 180ms",
        },
      }).accepted
    ).toBe(false);
  });

  it("rejects empty citation strings and empty evidence quotes", () => {
    const emptyPack = {
      ...pack,
      evidence: [
        {
          ...pack.evidence[0],
          quote: "",
        },
      ],
    } satisfies EvidencePack;

    expect(
      validateQuotes(pack, {
        citations: [""],
        summary: {
          headline: "Candidate regressed",
          body: "Empty citations do not ground narration.",
        },
      }).accepted
    ).toBe(false);
    expect(
      validateQuotes(emptyPack, {
        citations: ["p99 = 180ms"],
        summary: {
          headline: "Candidate regressed",
          body: "p99 = 180ms",
        },
      }).accepted
    ).toBe(false);
  });

  it("rejects citations formed by concatenating separate evidence quotes", () => {
    const splitPack = {
      ...pack,
      evidence: [
        {
          ...pack.evidence[0],
          quote: "p99 = 180ms",
        },
        {
          ...pack.evidence[0],
          id: "metric-2" as Id<"metrics">,
          quote: "p95 = 160ms",
        },
      ],
    } satisfies EvidencePack;

    expect(
      validateQuotes(splitPack, {
        citations: ["p99 = 180ms p95 = 160ms"],
        summary: {
          headline: "Candidate regressed",
          body: "p99 = 180ms p95 = 160ms",
        },
      }).accepted
    ).toBe(false);
  });

  it("validates overlapping citations only when each appears in one quote", () => {
    const overlapPack = {
      ...pack,
      evidence: [
        {
          ...pack.evidence[0],
          quote: "p99 = 180ms and p95 = 160ms",
        },
      ],
    } satisfies EvidencePack;

    expect(
      validateQuotes(overlapPack, {
        citations: ["p99 = 180ms", "180ms and p95"],
        summary: {
          headline: "Candidate regressed",
          body: "p99 = 180ms and p95 = 160ms",
        },
      }).accepted
    ).toBe(true);
    expect(
      validateQuotes(overlapPack, {
        citations: ["p99 = 180ms", "180ms and fabricated p95"],
        summary: {
          headline: "Candidate regressed",
          body: "p99 = 180ms and fabricated p95",
        },
      }).accepted
    ).toBe(false);
  });

  it("rejects duplicate valid citations when another citation is fabricated", () => {
    expect(
      validateQuotes(pack, {
        citations: [
          "p99 = 180ms @ 2026-05-28T14:00Z",
          "p99 = 180ms @ 2026-05-28T14:00Z",
          "p99 = 240ms @ 2026-05-28T14:00Z",
        ],
        summary: {
          headline: "Candidate regressed",
          body: "p99 = 180ms @ 2026-05-28T14:00Z and p99 = 240ms @ 2026-05-28T14:00Z",
        },
      }).accepted
    ).toBe(false);
  });

  it("rejects a longer cited claim that appends fabricated text to a valid quote", () => {
    expect(
      validateQuotes(pack, {
        citations: ["p99 = 180ms @ 2026-05-28T14:00Z after cache warmup"],
        summary: {
          headline: "Candidate regressed",
          body: "p99 = 180ms @ 2026-05-28T14:00Z after cache warmup",
        },
      }).accepted
    ).toBe(false);
  });
});
