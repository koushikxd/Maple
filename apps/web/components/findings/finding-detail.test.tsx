import { render, screen } from "@testing-library/react";
import type { Id } from "@workspace/api/model";
import { describe, expect, it, vi } from "vitest";
import { FindingDetail } from "@/components/findings/finding-detail";

const mockFinding = vi.hoisted(() => vi.fn());
const mockUpdate = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", () => ({
  useFinding: mockFinding,
  useUpdateFindingStatus: () => mockUpdate,
}));

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

const findingId = "findings:1" as Id<"findings">;
const baseFinding = {
  _id: findingId,
  projectId: "projects:1" as Id<"projects">,
  severity: "high",
  status: "open",
  title: "Owners endpoint p95 latency regression",
  summary: "Owners latency crossed the deterministic regression gate.",
  evidence: [
    {
      kind: "metric",
      id: "metrics:1",
      label: "Candidate p95 latency",
    },
  ],
  recommendation: {
    title: "Check owners data access",
    body: "Review database access on the owners path.",
  },
  updatedAt: 1_800_000_000_000,
} as const;

describe("FindingDetail", () => {
  it("renders deterministic-only findings without AI analysis", () => {
    mockFinding.mockReturnValue(baseFinding);

    render(<FindingDetail findingId={findingId} />);

    expect(screen.getByText(baseFinding.title)).toBeInTheDocument();
    expect(screen.getByText("Recommendation")).toBeInTheDocument();
    expect(screen.queryByText("AI analysis")).not.toBeInTheDocument();
  });

  it("renders enriched finding analysis when present", () => {
    mockFinding.mockReturnValue({
      ...baseFinding,
      analysis: {
        meaning: "The owners latency signal is worth checking before release.",
        next: "Inspect the cited owners latency metric window first.",
        caveat: "This localizes the signal, it does not prove the root cause.",
        citations: baseFinding.evidence,
        generatedAt: 1_800_000_000_100,
      },
    });

    render(<FindingDetail findingId={findingId} />);

    expect(screen.getByText("AI analysis")).toBeInTheDocument();
    expect(screen.getByText("What this means")).toBeInTheDocument();
    expect(
      screen.getByText(
        "The owners latency signal is worth checking before release."
      )
    ).toBeInTheDocument();
    expect(screen.getByText("Next check")).toBeInTheDocument();
    expect(
      screen.getByText("Inspect the cited owners latency metric window first.")
    ).toBeInTheDocument();
    expect(screen.getByText("Caveat")).toBeInTheDocument();
  });
});
