import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import Page from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/lib/api", () => ({
  useProjects: () => [],
  useCreateProject: () => vi.fn(),
}));

describe("Projects index", () => {
  it("renders the projects landing content", () => {
    render(<Page />);

    expect(
      screen.getByRole("heading", { name: "Projects" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("No projects yet. Create your first one above.")
    ).toBeInTheDocument();
  });
});
