import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Page } from "./page";

describe("Page", () => {
  it("renders the scaffold landing content", () => {
    render(<Page />);

    expect(
      screen.getByRole("heading", { name: "Project ready!" })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Button" })).toBeInTheDocument();
  });
});
