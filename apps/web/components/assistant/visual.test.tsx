import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChatVisualList } from "@/components/assistant/visual";

vi.mock("recharts", () => ({
  Area: () => null,
  AreaChart: ({ children }: { children?: React.ReactNode }) => (
    <div data-testid="area-chart">{children}</div>
  ),
  Bar: () => null,
  BarChart: ({ children }: { children?: React.ReactNode }) => (
    <div data-testid="bar-chart">{children}</div>
  ),
  CartesianGrid: () => null,
  Rectangle: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));

vi.mock("@/components/ui/chart", () => ({
  ChartContainer: ({ children }: { children?: React.ReactNode }) => (
    <div>{children}</div>
  ),
  ChartTooltip: () => null,
  ChartTooltipContent: () => null,
}));

vi.mock("@/lib/api", () => ({
  useActiveProjectId: () => "project_test_id",
  useDashboard: () => ({
    hasRuns: true,
    project: { name: "Demo project" },
    trend: [
      {
        runId: "run_1",
        startedAt: 1_800_000_000_000,
        name: "Baseline",
        source: "k6",
        p95: 120,
        errorRate: 0.01,
        requestCount: 1000,
        durationMs: 60_000,
      },
    ],
    verdicts: { passed: 1, failed: 2, inconclusive: 0 },
    runs: [
      {
        _id: "run_1",
        endedAt: 1_800_000_060_000,
        name: "Baseline",
        source: "k6",
        startedAt: 1_800_000_000_000,
        status: "ready",
        summary: { requestCount: 1000, errorRate: 0.01, p95: 120 },
      },
    ],
  }),
}));

describe("ChatVisualList", () => {
  it("renders trusted dashboard visuals inside chat", () => {
    render(
      <ChatVisualList
        visuals={[
          { kind: "performanceTrend", range: "30d" },
          { kind: "recentRuns", range: "30d", limit: 5 },
        ]}
      />
    );

    expect(screen.getByText("Performance trend")).toBeInTheDocument();
    expect(screen.getByText("Baseline")).toBeInTheDocument();
  });
});
