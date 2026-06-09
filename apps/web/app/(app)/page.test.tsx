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
  useDashboard: () => ({ hasRuns: false }),
}));

describe("Dashboard (first run) page", () => {
  it("renders the upload artifact surface", () => {
    render(<Page />);

    expect(
      screen.getByText("Click or drag and drop the files")
    ).toBeInTheDocument();
    expect(
      screen.getByText("k6, JMeter, or Gatling result file")
    ).toBeInTheDocument();
  });
});
