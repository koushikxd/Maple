import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Page from "./page";

describe("Page", () => {
  it("renders the upload landing content", () => {
    render(<Page />);

    expect(
      screen.getByRole("heading", { name: "Upload File" })
    ).toBeInTheDocument();
    expect(screen.getByText("Choose file")).toBeInTheDocument();
  });
});
