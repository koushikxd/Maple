import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import Page from "./page";

vi.mock("@/lib/api", () => ({
  useActiveProjectId: () => "project_test_id",
  useUploadArtifact: () => vi.fn(),
}));

describe("Dashboard (upload) page", () => {
  it("renders the upload artifact surface", () => {
    render(<Page />);

    expect(
      screen.getByRole("heading", { name: "Upload File" })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Please drop a performance test file here to start the analysis."
      )
    ).toBeInTheDocument();
  });
});
