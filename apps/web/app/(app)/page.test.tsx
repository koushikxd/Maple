import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import Page from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/lib/api", () => ({
  useActiveProjectId: () => "project_test_id",
  useUploadArtifact: () => vi.fn(),
  // No runs yet → the dashboard renders the first-run upload hero.
  useProjectOverview: () => ({
    project: { name: "Test project" },
    runs: [],
    reports: [],
    findings: [],
  }),
}));

describe("Dashboard (first run) page", () => {
  it("renders the upload artifact surface", () => {
    render(<Page />);

    expect(screen.getByText("Drop to analyze")).toBeInTheDocument();
    expect(
      screen.getByText("k6, JMeter, or Gatling result file")
    ).toBeInTheDocument();
  });
});
