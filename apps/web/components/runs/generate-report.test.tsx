import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Id } from "@workspace/api/model";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GenerateReportButton } from "@/components/runs/generate-report";
import { TooltipProvider } from "@/components/ui/tooltip";

const generate = vi.fn();
const push = vi.fn();
const generateReportName = /generate report/i;
const chooseBaselinesName = /choose baselines/i;
const baselineOneName = /baseline 1/i;
const baselineFourName = /baseline 4/i;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    loading: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock("@/lib/api", () => ({
  useGenerateReport: () => generate,
  useReports: () => [],
}));

const projectId = "projects:1" as Id<"projects">;
const run = {
  _id: "runs:candidate" as Id<"runs">,
  name: "candidate",
  status: "ready",
  startedAt: 10_000,
} as const;

const baseline = (index: number) =>
  ({
    _id: `runs:baseline-${index}` as Id<"runs">,
    name: `baseline ${index}`,
    status: "ready",
    startedAt: 10_000 - index,
  }) as const;

const renderButton = (
  runs: ComponentProps<typeof GenerateReportButton>["runs"]
) =>
  render(
    <TooltipProvider>
      <GenerateReportButton projectId={projectId} run={run} runs={runs} />
    </TooltipProvider>
  );

describe("GenerateReportButton", () => {
  beforeEach(() => {
    generate.mockReset();
    generate.mockResolvedValue({ reportId: "reports:1" });
    push.mockReset();
  });

  it("is disabled with fewer than three earlier ready baselines", () => {
    renderButton([baseline(1), baseline(2)]);

    fireEvent.click(screen.getByRole("button", { name: generateReportName }));

    expect(generate).not.toHaveBeenCalled();
  });

  it("sends the three most recent valid baselines by default", async () => {
    renderButton([
      baseline(1),
      baseline(2),
      baseline(3),
      baseline(4),
      {
        ...baseline(5),
        status: "processing",
      },
    ]);

    fireEvent.click(screen.getByRole("button", { name: generateReportName }));

    await waitFor(() =>
      expect(generate).toHaveBeenCalledWith({
        projectId,
        runId: run._id,
        baselineIds: ["runs:baseline-1", "runs:baseline-2", "runs:baseline-3"],
      })
    );
  });

  it("sends the selected baseline set", async () => {
    renderButton([baseline(1), baseline(2), baseline(3), baseline(4)]);

    fireEvent.pointerDown(
      screen.getByRole("button", { name: chooseBaselinesName })
    );
    fireEvent.click(
      await screen.findByRole("menuitemcheckbox", { name: baselineOneName })
    );
    fireEvent.click(
      await screen.findByRole("menuitemcheckbox", { name: baselineFourName })
    );

    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("menu")).not.toBeInTheDocument()
    );

    fireEvent.click(screen.getByRole("button", { name: generateReportName }));

    await waitFor(() =>
      expect(generate).toHaveBeenCalledWith({
        projectId,
        runId: run._id,
        baselineIds: ["runs:baseline-2", "runs:baseline-3", "runs:baseline-4"],
      })
    );
  });
});
