import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { Route } from "../../routing/route.types";
import { openDemoServices, pngFile, renderWithServices } from "../../session/testing";
import { InspectScreen } from "./InspectScreen";

// Round 02 is ready (editable); round 01 is judged (read-only). Tests press 100% so screen pixels equal artwork pixels.

afterEach(cleanup);

describe("InspectScreen on a ready round", () => {
  test("drawing a rectangle and rating it saves the region and judgment in one PUT", async () => {
    const { client } = await renderInspect("02", "02-v01");
    await startMarking();
    drawRectangle({ x: 10, y: 20 }, { x: 110, y: 70 });
    await screen.findByRole("dialog");
    rate("Typography", 4);
    await waitFor(() => {
      const lastPut = client.putLog.at(-1);
      expect(lastPut?.directory).toBe("02");
      expect(lastPut?.judgments.regions.map((region) => region.rect)).toEqual([
        { x_px: 10, y_px: 20, width_px: 100, height_px: 50 },
      ]);
      expect(lastPut?.judgments.judgments.map((judgment) => judgment.rating)).toEqual([4]);
    });
  });

  test("the keyboard places and saves a region", async () => {
    const { client } = await renderInspect("02", "02-v01");
    await startMarking();
    fireEvent.keyDown(window, { key: "r" });
    fireEvent.keyDown(window, { key: "Enter" });
    await waitFor(() => expect(client.putLog.at(-1)?.judgments.regions).toHaveLength(1));
  });

  test("escape cancels an unfinished region", async () => {
    const { client } = await renderInspect("02", "02-v01");
    await startMarking();
    fireEvent.keyDown(window, { key: "R" });
    expect(screen.getByTestId("region-draft")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("region-draft")).toBeNull();
    expect(client.putLog).toEqual([]);
  });

  test("escape returns to the round's sheet once no region is being placed", async () => {
    const { navigate } = await renderInspect("02", "02-v01");
    await startMarking();
    fireEvent.keyDown(window, { key: "r" });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(navigate).toHaveBeenCalledExactlyOnceWith(SHEET_ROUTE);
  });

  test("escape closes an open popover and stays, even while the key is held", async () => {
    const { navigate } = await renderInspect("02", "02-v01");
    await startMarking();
    drawRectangle({ x: 10, y: 20 }, { x: 110, y: 70 });
    await screen.findByRole("dialog");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(window, { key: "Escape", repeat: true });
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(navigate).toHaveBeenCalledExactlyOnceWith(SHEET_ROUTE);
  });

  test("a removed region comes back with undo", async () => {
    const { client } = await renderInspect("02", "02-v01");
    await startMarking();
    drawRectangle({ x: 10, y: 20 }, { x: 110, y: 70 });
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Remove region M-03" }));
    const undo = await screen.findByRole("button", { name: /UNDO/ });
    await waitFor(() => expect(client.putLog.at(-1)?.judgments.regions).toHaveLength(0));
    fireEvent.click(undo);
    await waitFor(() => expect(client.putLog.at(-1)?.judgments.regions).toHaveLength(1));
  });

  test.each(["Delete", "Backspace"])(
    "%s removes the selected region, and undo brings it back",
    async (key) => {
      const { client } = await renderInspect("02", "02-v01");
      await startMarking();
      drawRectangle({ x: 10, y: 20 }, { x: 110, y: 70 });
      await screen.findByRole("dialog");
      rate("Typography", 4);
      await waitFor(() => expect(client.putLog.at(-1)?.judgments.judgments).toHaveLength(1));
      // Focus is still on the star that was pressed.
      fireEvent.keyDown(within(screen.getByRole("dialog")).getByRole("radio", { checked: true }), { key });
      await waitFor(() => expect(client.putLog.at(-1)?.judgments.regions).toHaveLength(0));
      expect(screen.queryByRole("dialog")).toBeNull();
      fireEvent.click(await screen.findByRole("button", { name: /UNDO/ }));
      await waitFor(() => expect(client.putLog.at(-1)?.judgments.judgments).toHaveLength(1));
    },
  );

  test("the popover of a selected region offers to remove it", async () => {
    const { client } = await renderInspect("02", "02-v01");
    await startMarking();
    drawRectangle({ x: 10, y: 20 }, { x: 110, y: 70 });
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove M-03" }));
    await waitFor(() => expect(client.putLog.at(-1)?.judgments.regions).toHaveLength(0));
  });

  test("Backspace in a note edits the note and keeps the region", async () => {
    const { client } = await renderInspect("02", "02-v01");
    const field = await openNewRegionNote();
    fireEvent.keyDown(field, { key: "Backspace" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(client.putLog.at(-1)?.judgments.regions).toHaveLength(1);
  });

  test("escape closes the popover while a star has focus", async () => {
    await renderInspect("02", "02-v01");
    await startMarking();
    drawRectangle({ x: 10, y: 20 }, { x: 110, y: 70 });
    const dialog = await screen.findByRole("dialog");
    fireEvent.keyDown(within(dialog).getAllByRole("radio")[0] as HTMLElement, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("next follows variant numbers", async () => {
    const { navigate } = await renderInspect("02", "02-v01");
    fireEvent.click(await screen.findByRole("button", { name: "Next ›" }));
    expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining({ variantId: "02-v02" }));
  });

  test("arrow keys step between designs until a region is placed, then they move it", async () => {
    const { navigate, client } = await renderInspect("02", "02-v01");
    await startMarking();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining({ variantId: "02-v02" }));
    navigate.mockClear();
    fireEvent.keyDown(window, { key: "r" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Enter" });
    await waitFor(() => expect(client.putLog.at(-1)?.judgments.regions).toHaveLength(1));
  });
});

describe("flagging the design that is open", () => {
  const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

  test("P and X flag it, the same key clears it, and no region is made", async () => {
    const { client } = await renderInspect("02", "02-v01");
    await screen.findByRole("button", { name: "Pick" });
    fireEvent.keyDown(window, { key: "p" });
    await waitFor(() => expect(pressed("Pick")).toBe("true"));
    fireEvent.keyDown(window, { key: "x" });
    await waitFor(() => expect(pressed("Reject")).toBe("true"));
    expect(pressed("Pick")).toBe("false");
    await waitFor(() =>
      expect(client.putLog.at(-1)?.judgments).toMatchObject({
        flags: [{ variant_id: "v01", flag: "reject" }],
        regions: [],
        judgments: [],
      }),
    );
    fireEvent.keyDown(window, { key: "X" });
    await waitFor(() => expect(pressed("Reject")).toBe("false"));
  });

  test("the labelled controls do the same, and the arrows still step between designs afterwards", async () => {
    const { client, navigate } = await renderInspect("02", "02-v01");
    fireEvent.click(await screen.findByRole("button", { name: "Pick" }));
    await waitFor(() => expect(pressed("Pick")).toBe("true"));
    await waitFor(() =>
      expect(client.putLog.at(-1)?.judgments.flags).toEqual([{ variant_id: "v01", flag: "pick" }]),
    );
    fireEvent.keyDown(screen.getByRole("button", { name: "Pick" }), { key: "ArrowRight" });
    expect(navigate).toHaveBeenLastCalledWith(expect.objectContaining({ variantId: "02-v02" }));
  });

  test("typing PX into a note changes no flag", async () => {
    const { client } = await renderInspect("02", "02-v01");
    const field = await openNewRegionNote();
    for (const key of ["P", "X", "p", "x"]) {
      fireEvent.keyDown(field, { key });
    }
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(client.putLog.at(-1)?.judgments.judgments).toHaveLength(1));
    expect(client.putLog.every((put) => (put.judgments.flags ?? []).length === 0)).toBe(true);
    expect(pressed("Pick")).toBe("false");
    expect(pressed("Reject")).toBe("false");
  });

  test("a judged round shows the flag and refuses a change", async () => {
    const { client } = await renderInspect("01", "01-v02", (session) => {
      const judgments = session.rounds[0]?.judgments;
      if (judgments) {
        judgments.flags = [{ variant_id: "v02", flag: "reject" }];
      }
    });
    const reject = (await screen.findByRole("button", { name: "Reject" })) as HTMLButtonElement;
    expect(reject.getAttribute("aria-pressed")).toBe("true");
    expect(reject.disabled).toBe(true);
    fireEvent.keyDown(window, { key: "p" });
    fireEvent.click(screen.getByRole("button", { name: "Pick" }));
    expect(pressed("Pick")).toBe("false");
    expect(client.putLog).toEqual([]);
  });
});

describe("InspectScreen keeps what the person was doing", () => {
  test("a ready round offers Send to agent", async () => {
    const { navigate } = await renderInspect("02", "02-v01");
    fireEvent.click(await screen.findByRole("button", { name: /Send to agent/ }));
    expect(navigate).toHaveBeenCalledWith({ name: "send", workspaceId: "demo", roundId: "02" });
  });

  test("a judged round says it was sent and links to the next round", async () => {
    await renderInspect("01", "01-v02");
    expect(await screen.findByText("SENT TO AGENT")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Next round R2/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Send to agent/ })).toBeNull();
  });

  test("a typed note is saved when the popover closes without SAVE NOTE", async () => {
    const { client } = await renderInspect("02", "02-v01");
    await openNewRegionNote();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() =>
      expect(client.putLog.at(-1)?.judgments.judgments.map((judgment) => judgment.note)).toEqual([
        "Kerning feels loose",
      ]),
    );
  });

  test("a typed note is saved when focus leaves the note", async () => {
    const { client } = await renderInspect("02", "02-v01");
    const field = await openNewRegionNote();
    fireEvent.blur(field, { relatedTarget: document.body });
    await waitFor(() =>
      expect(client.putLog.at(-1)?.judgments.judgments.map((judgment) => judgment.note)).toEqual([
        "Kerning feels loose",
      ]),
    );
  });

  test("CANCEL discards a typed note", async () => {
    const { client } = await renderInspect("02", "02-v01");
    await openNewRegionNote();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "CANCEL" }));
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(client.putLog.flatMap((put) => put.judgments.judgments)).toEqual([]);
  });

  test("a separate note in progress is saved when the popover closes", async () => {
    const { client } = await renderInspect("02", "02-v01");
    await startMarking();
    drawRectangle({ x: 10, y: 20 }, { x: 110, y: 70 });
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "+ Add note" }));
    fireEvent.change(within(dialog).getByLabelText("Note"), { target: { value: "Try a warmer red" } });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(client.putLog.at(-1)?.judgments.judgments.map((judgment) => judgment.note)).toEqual([
        "Try a warmer red",
      ]),
    );
  });

  test("SAVE NOTE on a separate note saves it once, even after the popover closes (#333)", async () => {
    const { client } = await renderInspect("02", "02-v01");
    await startMarking();
    drawRectangle({ x: 10, y: 20 }, { x: 110, y: 70 });
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "+ Add note" }));
    fireEvent.change(within(dialog).getByLabelText("Note"), { target: { value: "Nice" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "SAVE NOTE" }));
    await waitFor(() => expect(within(dialog).queryByLabelText("Note")).toBeNull());
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const savedNotes = client.putLog
      .at(-1)
      ?.judgments.judgments.filter((judgment) => judgment.note === "Nice");
    expect(savedNotes).toHaveLength(1);
  });

  test("a colour picked in a note lands in it as a hex code and is shown with a chip of that colour", async () => {
    const { client } = await renderInspect("02", "02-v01");
    await openNewRegionNote();
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Insert a colour: Note on Typography"), {
      target: { value: "#1e4fbf" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "SAVE NOTE" }));
    await waitFor(() =>
      expect(client.putLog.at(-1)?.judgments.judgments.map((judgment) => judgment.note)).toEqual([
        "Kerning feels loose #1E4FBF",
      ]),
    );
    // Once in the popover's row and once in the regions list.
    await waitFor(() => expect(document.querySelectorAll('[data-colour="#1E4FBF"]')).toHaveLength(2));
  });
});

describe("images on a note, on a ready round", () => {
  const lastJudgments = (client: Awaited<ReturnType<typeof renderInspect>>["client"]) =>
    client.putLog.at(-1)?.judgments.judgments ?? [];

  async function openNewRegion() {
    await startMarking();
    drawRectangle({ x: 10, y: 20 }, { x: 110, y: 70 });
    return screen.findByRole("dialog");
  }

  test("an image chosen with the file button is cited by that row's judgment and shown as a thumbnail", async () => {
    const { client } = await renderInspect("02", "02-v01");
    const dialog = await openNewRegion();
    fireEvent.change(within(dialog).getByLabelText("Image file for note on Typography"), {
      target: { files: [pngFile()] },
    });
    await waitFor(() =>
      expect(lastJudgments(client)).toEqual([
        expect.objectContaining({
          rating: 0,
          note: null,
          category: expect.objectContaining({ name: "Typography" }),
          attachments: [expect.objectContaining({ width_px: 40, height_px: 20 })],
        }),
      ]),
    );
    expect(
      await within(dialog).findByRole("img", { name: "Reference 1 on note on Typography" }),
    ).toBeTruthy();
    expect(await screen.findByText("1 IMAGE")).toBeTruthy();
    // Removing the only thing the judgment holds removes the judgment.
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove image 1 from note on Typography" }));
    await waitFor(() => expect(lastJudgments(client)).toEqual([]));
  });

  test("a second image joins the first, and rating the row keeps both", async () => {
    const { client } = await renderInspect("02", "02-v01");
    const dialog = await openNewRegion();
    fireEvent.change(within(dialog).getByLabelText("Image file for note on Typography"), {
      target: { files: [pngFile([200, 30, 30]), pngFile([30, 30, 200])] },
    });
    await waitFor(() => expect(lastJudgments(client)[0]?.attachments).toHaveLength(2));
    rate("Typography", 4);
    await waitFor(() =>
      expect(lastJudgments(client)).toEqual([
        expect.objectContaining({ rating: 4, attachments: [expect.anything(), expect.anything()] }),
      ]),
    );
  });

  test("an image pasted into a note being written is attached to that note", async () => {
    const { client } = await renderInspect("02", "02-v01");
    const field = await openNewRegionNote();
    fireEvent.paste(field, { clipboardData: { files: [pngFile()] } });
    await waitFor(() => expect(lastJudgments(client)[0]?.attachments).toHaveLength(1));
  });

  test("a file dragged over the popover shows the rows as targets, and a drop on a row attaches there", async () => {
    const { client } = await renderInspect("02", "02-v01");
    const dialog = await openNewRegion();
    const row = within(dialog).getByRole("group", { name: /^Colour:/ });
    const dataTransfer = { files: [pngFile()], types: ["Files"] };
    fireEvent.dragOver(row, { dataTransfer });
    expect(dialog.getAttribute("data-dragging")).toBe("true");
    expect(row.closest("[data-drop-hover]")).toBeTruthy();
    fireEvent.drop(row, { dataTransfer });
    await waitFor(() =>
      expect(lastJudgments(client)).toEqual([
        expect.objectContaining({
          category: expect.objectContaining({ name: "Colour" }),
          attachments: [expect.anything()],
        }),
      ]),
    );
    expect(dialog.getAttribute("data-dragging")).toBeNull();
  });

  test("a drop that misses every row opens a separate note holding the image", async () => {
    const { client } = await renderInspect("02", "02-v01");
    const dialog = await openNewRegion();
    fireEvent.drop(within(dialog).getByRole("heading", { level: 2 }), {
      dataTransfer: { files: [pngFile()], types: ["Files"] },
    });
    expect(await within(dialog).findByRole("img", { name: "Reference 1 on separate note" })).toBeTruthy();
    expect(client.putLog.flatMap((put) => put.judgments.judgments)).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "SAVE NOTE" }));
    await waitFor(() =>
      expect(lastJudgments(client)).toEqual([
        expect.objectContaining({ category: null, rating: 0, note: null, attachments: [expect.anything()] }),
      ]),
    );
  });

  test("a file that is not an image is refused beside the note, and nothing is saved", async () => {
    const { client } = await renderInspect("02", "02-v01");
    const dialog = await openNewRegion();
    fireEvent.change(within(dialog).getByLabelText("Image file for note on Typography"), {
      target: { files: [new File(["not an image"], "notes.txt", { type: "text/plain" })] },
    });
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toMatch(/^Image not added\. Only a PNG, JPEG or WebP image/);
    expect(client.putLog.flatMap((put) => put.judgments.judgments)).toEqual([]);
  });

  test("a fifth image on one note is refused with the reason", async () => {
    const { client } = await renderInspect("02", "02-v01");
    const dialog = await openNewRegion();
    const shades = [10, 60, 110, 160, 210];
    fireEvent.change(within(dialog).getByLabelText("Image file for note on Typography"), {
      target: { files: shades.map((shade) => pngFile([shade, 0, 0])) },
    });
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toMatch(/A note holds at most 4 images/);
    expect(lastJudgments(client)[0]?.attachments).toHaveLength(4);
  });
});

describe("InspectScreen on a judged round", () => {
  test("escape returns to the round's sheet", async () => {
    const { navigate } = await renderInspect("01", "01-v02");
    await screen.findByRole("button", { name: "100%" });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(navigate).toHaveBeenCalledExactlyOnceWith({ ...SHEET_ROUTE, roundId: "01" });
  });

  test("dragging draws nothing and the reason is shown", async () => {
    const { client } = await renderInspect("01", "01-v02");
    fireEvent.click(await screen.findByRole("button", { name: "100%" }));
    expect(screen.getByRole("note").textContent).toBe("Sent to the agent; marks are locked.");
    drawRectangle({ x: 10, y: 20 }, { x: 110, y: 70 });
    fireEvent.keyDown(window, { key: "r" });
    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(client.putLog).toEqual([]);
  });

  test("the popover shows the judgment but cannot change it", async () => {
    const { client } = await renderInspect("01", "01-v02");
    fireEvent.click(await screen.findByRole("button", { name: "M-01" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Sent to the agent/)).toBeTruthy();
    const rows = dialog.querySelector("fieldset");
    expect(rows?.disabled).toBe(true);
    expect((within(dialog).getByRole("button", { name: "+ Add note" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(client.putLog).toEqual([]);
  });

  test("images on a note are shown, with no way to add or remove one", async () => {
    await renderInspect("01", "01-v02", (session) => {
      const judgment = session.rounds[0]?.judgments?.judgments[0];
      if (judgment) {
        judgment.attachments = [{ file: `${"a".repeat(64)}.png`, width_px: 40, height_px: 20 }];
      }
    });
    fireEvent.click(await screen.findByRole("button", { name: "M-01" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("img", { name: /^Reference 1 on note on / })).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /^Add image/ })).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /^Remove image/ })).toBeNull();
    fireEvent.drop(within(dialog).getByRole("heading", { level: 2 }), {
      dataTransfer: { files: [pngFile()], types: ["Files"] },
    });
    expect(within(dialog).queryByLabelText("Separate note")).toBeNull();
  });

  test("a region cannot be removed", async () => {
    await renderInspect("01", "01-v02");
    const remove = await screen.findByRole("button", { name: "Remove region M-01" });
    expect((remove as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "M-01" }));
    await screen.findByRole("dialog");
    fireEvent.keyDown(window, { key: "Delete" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove region M-01" })).toBeTruthy();
  });
});

// === HELPERS ===

const SHEET_ROUTE: Route = { name: "sheet", workspaceId: "demo", roundId: "02" };

describe("using a variant as a reference", () => {
  const stored = (client: Awaited<ReturnType<typeof renderInspect>>["client"]) =>
    client.sessions.get("demo")?.session.references?.references ?? [];

  test("Use as reference adds the variant with the person's role and note, named by round and variant", async () => {
    const { client } = await renderInspect("02", "02-v01");
    fireEvent.click(await screen.findByRole("button", { name: "Use R2 V-01 as reference" }));
    const dialog = screen.getByRole("dialog", { name: "Use R2 V-01 as reference" });
    fireEvent.change(within(dialog).getByLabelText("Your note"), {
      target: { value: "This layout, for the label rounds" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "FIXED" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "ADD REFERENCE" }));

    expect(await within(dialog).findByText(/R2 V-01 is now a reference/)).toBeTruthy();
    expect(stored(client)[1]).toMatchObject({
      id: "r02-v01",
      role: "fixed",
      note: "This layout, for the label rounds",
      provenance: { kind: "variant", session: "demo", round: 2, variant_id: "v01" },
    });
    expect(
      within(dialog)
        .getByRole("link", { name: /OPEN IT IN REFERENCES/ })
        .getAttribute("href"),
    ).toBe("/w/demo/references/r02-v01");
  });

  test("a variant that is already a reference stores nothing new and says so", async () => {
    const { client } = await renderInspect("02", "02-v01");
    for (const _attempt of [1, 2]) {
      fireEvent.click(await screen.findByRole("button", { name: "Use R2 V-01 as reference" }));
      fireEvent.click(screen.getByRole("button", { name: "ADD REFERENCE" }));
      await screen.findByRole("status");
      if (_attempt === 1) {
        fireEvent.click(screen.getByRole("button", { name: "DONE" }));
      }
    }
    expect(screen.getByText(/R2 V-01 is already a reference/)).toBeTruthy();
    expect(stored(client)).toHaveLength(2);
  });

  test("keys pressed in the dialog do not reach the screen behind it", async () => {
    const { client, navigate } = await renderInspect("02", "02-v01");
    fireEvent.click(await screen.findByRole("button", { name: "Use R2 V-01 as reference" }));
    const dialog = screen.getByRole("dialog", { name: "Use R2 V-01 as reference" });
    const guide = within(dialog).getByRole("button", { name: "GUIDE" });
    fireEvent.keyDown(guide, { key: "x" });
    fireEvent.keyDown(guide, { key: "Escape" });
    fireEvent.keyDown(guide, { key: "ArrowRight" });
    expect(navigate).not.toHaveBeenCalled();
    expect(client.putLog).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "CANCEL" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("a judged round's variant can be used too", async () => {
    const { client } = await renderInspect("01", "01-v02");
    fireEvent.click(await screen.findByRole("button", { name: "Use R1 V-02 as reference" }));
    fireEvent.click(screen.getByRole("button", { name: "ADD REFERENCE" }));
    await screen.findByText(/R1 V-02 is now a reference/);
    expect(stored(client)[1]?.provenance).toEqual({
      kind: "variant",
      session: "demo",
      round: 1,
      variant_id: "v02",
    });
  });
});

async function renderInspect(
  roundId: string,
  variantId: string,
  edit?: Parameters<typeof openDemoServices>[0],
) {
  const { services, client } = await openDemoServices(edit);
  const navigate = vi.fn();
  const route: Extract<Route, { name: "inspect" }> = {
    name: "inspect",
    workspaceId: "demo",
    roundId,
    variantId,
  };
  renderWithServices(services, <InspectScreen route={route} navigate={navigate} />);
  return { client, navigate };
}

/** Marking needs no switching on; this only sets the zoom so test coordinates are artwork pixels. */
async function startMarking() {
  fireEvent.click(await screen.findByRole("button", { name: "100%" }));
}

function drawRectangle(from: { x: number; y: number }, to: { x: number; y: number }) {
  const viewport = screen.getByTestId("inspect-viewport");
  fireEvent.pointerDown(viewport, { button: 0, clientX: from.x, clientY: from.y });
  fireEvent.pointerMove(viewport, { clientX: to.x, clientY: to.y });
  fireEvent.pointerUp(viewport, { clientX: to.x, clientY: to.y });
}

async function openNewRegionNote() {
  await startMarking();
  drawRectangle({ x: 10, y: 20 }, { x: 110, y: 70 });
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Add note on Typography" }));
  const field = within(dialog).getByLabelText("Note on Typography");
  fireEvent.change(field, { target: { value: "Kerning feels loose " } });
  return field;
}

function rate(categoryName: string, stars: number) {
  const dialog = screen.getByRole("dialog");
  const group = within(dialog).getByRole("group", { name: new RegExp(`^${categoryName}:`) });
  fireEvent.click(within(group).getByRole("radio", { name: new RegExp(`^${stars} of 5`) }));
}
