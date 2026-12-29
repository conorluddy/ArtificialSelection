import type { ReferenceEntry } from "@session/records";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import type { MemorySession, MemorySessionClient } from "../../session/memorySessionClient";
import { DEMO_SESSION_ID, openDemoServices, pngFile, renderWithServices } from "../../session/testing";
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

  test("a reference that was a variant of this session is named as on the sheet and links to it", async () => {
    await renderReferences((session) => {
      addReference(session, {
        id: "r01-v02",
        file: "r01-v02.png",
        provenance: { kind: "variant", session: "demo", round: 1, variant_id: "v02" },
      });
      addReference(session, {
        id: "r03-v01",
        file: "r03-v01.png",
        provenance: { kind: "variant", session: "last-year", round: 3, variant_id: "v01" },
      });
    });
    const link = await screen.findByRole("link", { name: "R1 V-02" });
    expect(link.getAttribute("href")).toBe("/w/demo/r/01/v/01-v02");
    expect(screen.getByText(/A VARIANT OF LAST-YEAR · R3 · V01/)).toBeTruthy();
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

describe("adding and changing references on the page", () => {
  const chooser = () => screen.getByLabelText("Image file for a new reference");
  const stored = (client: MemorySessionClient) =>
    client.sessions.get(DEMO_SESSION_ID)?.session.references?.references ?? [];

  async function addImage(file: File, note = "", role: "GUIDE" | "FIXED" = "GUIDE") {
    fireEvent.change(chooser(), { target: { files: [file] } });
    const form = await screen.findByRole("form", { name: "New reference" });
    if (note) {
      fireEvent.change(within(form).getByLabelText("Your note"), { target: { value: note } });
    }
    fireEvent.click(within(form).getByRole("button", { name: role }));
    fireEvent.click(within(form).getByRole("button", { name: "ADD REFERENCE" }));
    await waitFor(() => expect(screen.queryByRole("form", { name: "New reference" })).toBeNull());
  }

  test("a chosen image is added with the note as typed, as a guide unless told otherwise, and listed as added on the page", async () => {
    const client = await renderReferences();
    await screen.findByRole("region", { name: "guide references" });
    await addImage(pngFile([10, 20, 30], "Type sample.png"), "the type from this, not the colour");

    const guides = await screen.findByRole("region", { name: "guide references" });
    expect(await within(guides).findByText("the type from this, not the colour")).toBeTruthy();
    expect(within(guides).getByText(/ADDED ON THIS PAGE/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "References · 2" })).toBeTruthy();
    expect(stored(client)[1]).toMatchObject({
      id: "type-sample",
      role: "guide",
      note: "the type from this, not the colour",
      provenance: { kind: "page", file_name: "Type sample.png" },
    });
  });

  test("an image can be added as fixed, by dropping it on the page or pasting it", async () => {
    const client = await renderReferences();
    const zone = await screen.findByRole("region", { name: "Add a reference" });
    fireEvent.drop(zone, { dataTransfer: { types: ["Files"], files: [pngFile([1, 1, 1], "logo.png")] } });
    const form = await screen.findByRole("form", { name: "New reference" });
    fireEvent.click(within(form).getByRole("button", { name: "FIXED" }));
    fireEvent.click(within(form).getByRole("button", { name: "ADD REFERENCE" }));
    expect(await screen.findByRole("region", { name: "fixed references" })).toBeTruthy();

    fireEvent.paste(document, { clipboardData: { files: [pngFile([2, 2, 2], "image.png")] } });
    const pasted = await screen.findByRole("form", { name: "New reference" });
    expect(within(pasted).getByText("PASTED IMAGE")).toBeTruthy();
    fireEvent.click(within(pasted).getByRole("button", { name: "ADD REFERENCE" }));
    await waitFor(() => expect(stored(client)).toHaveLength(3));
    expect(stored(client).map((entry) => `${entry.id}:${entry.role}`)).toEqual([
      "palette-swatch:guide",
      "logo:fixed",
      "pasted:guide",
    ]);
  });

  test("the same image twice stores one and points at the existing reference", async () => {
    const client = await renderReferences();
    await screen.findByRole("region", { name: "guide references" });
    await addImage(pngFile([5, 5, 5], "one.png"));
    await addImage(pngFile([5, 5, 5], "two.png"));
    expect(await screen.findByText(/That image is already a reference: one\./)).toBeTruthy();
    expect(stored(client)).toHaveLength(2);
    expect(
      screen
        .getByRole("img", { name: /Guide reference: one/ })
        .closest("li")
        ?.hasAttribute("data-focused"),
    ).toBe(true);
  });

  test("a file that is not an image is refused with the reason, and nothing is stored", async () => {
    const client = await renderReferences();
    await screen.findByRole("region", { name: "guide references" });
    fireEvent.change(chooser(), {
      target: { files: [new File(["%PDF-1.7"], "brief.pdf", { type: "application/pdf" })] },
    });
    fireEvent.click(await screen.findByRole("button", { name: "ADD REFERENCE" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Only a PNG, JPEG or WebP/);
    expect(stored(client)).toHaveLength(1);
    // The form stays, so the person can cancel or see what was refused.
    fireEvent.click(screen.getByRole("button", { name: "CANCEL" }));
    expect(screen.queryByRole("form", { name: "New reference" })).toBeNull();
  });

  test("a note is edited and the role switched on the card, and stored as typed", async () => {
    const client = await renderReferences();
    fireEvent.click(await screen.findByRole("button", { name: "Edit palette-swatch" }));
    const form = screen.getByRole("form", { name: "Edit palette-swatch" });
    fireEvent.change(within(form).getByLabelText("Your note"), {
      target: { value: "  This exact orange  " },
    });
    fireEvent.click(within(form).getByRole("button", { name: "FIXED" }));
    fireEvent.click(within(form).getByRole("button", { name: "SAVE" }));

    const fixed = await screen.findByRole("region", { name: "fixed references" });
    expect(within(fixed).getByRole("img", { name: /Fixed reference: palette-swatch/ })).toBeTruthy();
    expect(stored(client)[0]).toMatchObject({
      role: "fixed",
      note: "  This exact orange  ",
      set_on_page: ["note", "role"],
    });
  });

  test("a failed save keeps the draft and says why", async () => {
    const client = await renderReferences();
    fireEvent.click(await screen.findByRole("button", { name: "Edit palette-swatch" }));
    client.failWritesWith = "The disk is full.";
    fireEvent.change(screen.getByLabelText("Your note"), { target: { value: "Kept draft" } });
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Not saved\. The disk is full\./);
    expect((screen.getByLabelText("Your note") as HTMLTextAreaElement).value).toBe("Kept draft");
  });

  test("a retired reference moves to its own group, leaves the count, and can be restored", async () => {
    const client = await renderReferences();
    fireEvent.click(await screen.findByRole("button", { name: "Retire palette-swatch" }));
    const retired = await screen.findByRole("region", { name: "retired references" });
    expect(within(retired).getByRole("img", { name: /Retired reference: palette-swatch/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "References · 0" })).toBeTruthy();
    expect(stored(client)[0]?.retired_at).toBeTruthy();

    fireEvent.click(within(retired).getByRole("button", { name: "Restore palette-swatch" }));
    expect(await screen.findByRole("region", { name: "guide references" })).toBeTruthy();
    expect(stored(client)[0]?.retired_at).toBeNull();
  });

  test("adding a retired image again offers to restore it", async () => {
    const client = await renderReferences();
    await screen.findByRole("region", { name: "guide references" });
    await addImage(pngFile([7, 7, 7], "seven.png"));
    fireEvent.click(await screen.findByRole("button", { name: "Retire seven" }));
    await screen.findByRole("region", { name: "retired references" });
    await addImage(pngFile([7, 7, 7], "again.png"));
    fireEvent.click(await screen.findByRole("button", { name: "RESTORE IT" }));
    await waitFor(() => expect(stored(client)[1]?.retired_at).toBeNull());
    expect(stored(client)).toHaveLength(2);
  });
});

async function renderReferences(
  edit: (session: MemorySession) => void = () => undefined,
  referenceId?: string,
) {
  const { services, client } = await openDemoServices(edit);
  renderWithServices(
    services,
    <ReferencesScreen
      route={{ name: "references", workspaceId: DEMO_SESSION_ID, ...(referenceId ? { referenceId } : {}) }}
      navigate={vi.fn()}
    />,
  );
  return client;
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
