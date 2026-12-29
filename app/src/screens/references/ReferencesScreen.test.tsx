import type { ReferenceEntry } from "@session/records";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import type { MemorySession } from "../../session/memorySessionClient";
import { DEMO_SESSION_ID, openDemoServices, renderWithServices } from "../../session/testing";
import { ReferencesScreen } from "./ReferencesScreen";

// The demo session: one guide added before round 1 (09:05) and round 2 (10:10) were started.

describe("ReferencesScreen", () => {
  test("the brief is shown read-only above the references, in a session that already has rounds", async () => {
    await renderReferences();
    const brief = await screen.findByRole("region", { name: "Brief" });
    expect(within(brief).getByText("Open studio night")).toBeTruthy();
    expect(within(brief).queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("heading", { name: "References · 1" })).toBeTruthy();
  });

  test("each reference shows its note in full, when it was added, how it arrived and which round first had it", async () => {
    await renderReferences();
    const guides = await screen.findByRole("region", { name: "guide references" });
    expect(within(guides).getByText("The orange I keep coming back to.")).toBeTruthy();
    expect(within(guides).getByText(/ADDED 01 DEC, \d\d:\d\d · A FILE THE AGENT WAS GIVEN/)).toBeTruthy();
    expect(within(guides).getByText("THE AGENT HAS HAD IT SINCE R1")).toBeTruthy();
  });

  test("fixed references are listed apart from guides, and one added between rounds names the later round", async () => {
    await renderReferences((session) => {
      addReference(session, {
        id: "logo",
        file: "logo.png",
        role: "fixed",
        added_at: "2026-12-01T09:30:00.000Z",
      });
    });
    const fixed = await screen.findByRole("region", { name: "fixed references" });
    expect(within(fixed).getByRole("img", { name: /Fixed reference: logo/ })).toBeTruthy();
    expect(within(fixed).getByText("THE AGENT HAS HAD IT SINCE R2")).toBeTruthy();
    expect(within(fixed).getByText("NO NOTE")).toBeTruthy();
  });

  test("a reference added after the latest round says no round has been started since", async () => {
    await renderReferences((session) => {
      addReference(session, { id: "late", file: "late.png", added_at: "2026-12-02T08:00:00.000Z" });
    });
    expect(await screen.findByText("NO ROUND HAS BEEN STARTED SINCE IT WAS ADDED")).toBeTruthy();
  });

  test("a reference that is not an image is listed by file name with its note and no preview", async () => {
    await renderReferences((session) => {
      addReference(session, { id: "brand-font", file: "brand-font.otf", note: "Headlines only" });
    });
    expect(await screen.findByText("brand-font.otf")).toBeTruthy();
    expect(screen.getByText("Headlines only")).toBeTruthy();
    expect(screen.queryByRole("img", { name: /brand-font/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Open brand-font at full size" })).toBeNull();
  });

  test("a reference opens over the list at Fit, switches to 100%, and closing returns to the list", async () => {
    await renderReferences();
    const open = await screen.findByRole("button", { name: "Open palette-swatch at full size" });
    open.focus();
    fireEvent.click(open);

    const viewer = screen.getByRole("dialog", { name: "palette-swatch at full size" });
    const stage = viewer.querySelector("[data-zoom]");
    expect(stage?.getAttribute("data-zoom")).toBe("fit");
    fireEvent.click(within(viewer).getByRole("button", { name: "100%" }));
    expect(stage?.getAttribute("data-zoom")).toBe("actual");
    // The list is still there behind the viewer, so it has not scrolled.
    expect(screen.getByRole("region", { name: "guide references" })).toBeTruthy();

    fireEvent.click(within(viewer).getByRole("button", { name: "CLOSE" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(open);
  });

  test("the reference a thumbnail led here from is marked", async () => {
    await renderReferences(() => undefined, "palette-swatch");
    const image = await screen.findByRole("img", { name: /Guide reference: palette-swatch/ });
    expect(image.closest("li")?.hasAttribute("data-focused")).toBe(true);
  });

  test("a session without references says so and still shows the brief", async () => {
    await renderReferences((session) => {
      session.session.references = null;
    });
    expect(await screen.findByText(/This session has no references/)).toBeTruthy();
    expect(screen.getByRole("region", { name: "Brief" })).toBeTruthy();
  });

  test("the page does not link to itself from the header", async () => {
    await renderReferences();
    await screen.findByRole("region", { name: "Brief" });
    expect(screen.queryByRole("link", { name: /Brief and references/ })).toBeNull();
    expect(screen.getByRole("link", { name: "CATEGORIES" })).toBeTruthy();
  });
});

async function renderReferences(
  edit: (session: MemorySession) => void = () => undefined,
  referenceId?: string,
) {
  const { services } = await openDemoServices(edit);
  renderWithServices(
    services,
    <ReferencesScreen
      route={{ name: "references", workspaceId: DEMO_SESSION_ID, ...(referenceId ? { referenceId } : {}) }}
      navigate={vi.fn()}
    />,
  );
}

function addReference(session: MemorySession, entry: Partial<ReferenceEntry> & { id: string; file: string }) {
  session.session.references?.references.push({
    role: "guide",
    sha256: "0".repeat(64),
    provenance: { kind: "file", source_path: `inputs/${entry.file}` },
    note: null,
    added_at: "2026-12-01T09:00:00.000Z",
    ...entry,
  });
}
