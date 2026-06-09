import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DeleteDialog } from "@/components/shared/delete";

const mocks = vi.hoisted(() => ({
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));
const onDelete = vi.fn();
const cancelName = /cancel/i;
const deleteButtonName = /^delete$/i;
const deleteReportName = /delete report/i;

vi.mock("sonner", () => ({
  toast: {
    error: mocks.toastError,
    success: mocks.toastSuccess,
  },
}));

const renderDialog = () =>
  render(
    <DeleteDialog
      description="Deleting this report removes the report, findings, and trace."
      label="Delete report"
      onDelete={onDelete}
      success="Report deleted"
      title="Delete report?"
    />
  );

describe("DeleteDialog", () => {
  beforeEach(() => {
    onDelete.mockReset();
    onDelete.mockResolvedValue(undefined);
    mocks.toastError.mockReset();
    mocks.toastSuccess.mockReset();
  });

  it("opens the warning and cancels without deleting", () => {
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: deleteReportName }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: cancelName }));

    expect(onDelete).not.toHaveBeenCalled();
  });

  it("confirms the delete callback", async () => {
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: deleteReportName }));
    fireEvent.click(screen.getByRole("button", { name: deleteButtonName }));

    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Report deleted");
  });

  it("shows the delete failure message", async () => {
    onDelete.mockRejectedValue(new Error("Analysis is still generating."));
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: deleteReportName }));
    fireEvent.click(screen.getByRole("button", { name: deleteButtonName }));

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("Delete failed", {
        description: "Analysis is still generating.",
      })
    );
  });
});
