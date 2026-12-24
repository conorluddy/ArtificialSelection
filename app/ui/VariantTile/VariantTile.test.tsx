import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { VariantTile } from "./VariantTile";

describe("VariantTile", () => {
  test("opens a finished variant from the keyboard-reachable frame", () => {
    const handleOpen = vi.fn();
    render(<VariantTile variantId="V-07" markCount={2} onOpen={handleOpen} />);
    fireEvent.click(screen.getByRole("button", { name: "Open V-07" }));
    expect(handleOpen).toHaveBeenCalledOnce();
  });

  test("states the mark count in words for screen readers", () => {
    render(<VariantTile variantId="V-07" markCount={2} />);
    expect(screen.getByText(/marks/).textContent).toBe(" marks");
  });

  test("offers a retry when generation failed, and nothing to open", () => {
    const handleRetry = vi.fn();
    render(<VariantTile variantId="V-11" state="failed" onRetry={handleRetry} />);
    expect(screen.queryByRole("button", { name: "Open V-11" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "RETRY" }));
    expect(handleRetry).toHaveBeenCalledOnce();
  });

  test("has no flag controls unless it is given a flag", () => {
    render(<VariantTile variantId="V-07" />);
    expect(screen.queryByRole("button", { name: "Pick V-07" })).toBeNull();
  });

  test("offers pick and reject by name, shows which is set, and reports the one pressed", () => {
    const handleFlag = vi.fn();
    render(<VariantTile variantId="V-07" flag="reject" onFlag={handleFlag} />);
    expect(screen.getByRole("button", { name: "Reject V-07" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Pick V-07" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Pick V-07" }));
    expect(handleFlag).toHaveBeenCalledWith("pick");
  });

  test("a locked flag is shown and cannot be changed", () => {
    const handleFlag = vi.fn();
    render(<VariantTile variantId="V-07" flag="pick" isFlagLocked onFlag={handleFlag} />);
    const pick = screen.getByRole("button", { name: "Pick V-07" }) as HTMLButtonElement;
    expect(pick.getAttribute("aria-pressed")).toBe("true");
    expect(pick.disabled).toBe(true);
    fireEvent.click(pick);
    expect(handleFlag).not.toHaveBeenCalled();
  });

  test("an unsaved flag says so on the tile, with a retry", () => {
    const handleRetry = vi.fn();
    render(<VariantTile variantId="V-07" flag="pick" onRetryFlagSave={handleRetry} />);
    expect(screen.getByRole("alert").textContent).toContain("NOT SAVED");
    fireEvent.click(screen.getByRole("button", { name: "RETRY" }));
    expect(handleRetry).toHaveBeenCalledOnce();
  });

  test("marks a pending tile as busy", () => {
    const { container } = render(<VariantTile variantId="V-16" state="pending" />);
    expect(container.firstElementChild?.getAttribute("aria-busy")).toBe("true");
  });
});
