import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { asId, type RoundId } from "../../domain/ids";
import type { MemorySession } from "../../session/memorySessionClient";
import { DEMO_SESSION_ID, openDemoServices, renderWithServices } from "../../session/testing";
import { ContactSheetScreen } from "./ContactSheetScreen";

const roundOne = asId<RoundId>("01");

describe("ContactSheetScreen", () => {
  beforeEach(() => window.sessionStorage.clear());

  test("tiles appear in variant-number order", async () => {
    await renderSheet("01");
    await screen.findByRole("button", { name: "Open V-01" });
    expect(shownVariantNumbers()).toEqual([1, 2, 3]);
  });

  test("the heading shows a thumbnail strip of the brief's references", async () => {
    await renderSheet("01");
    const strip = await screen.findByRole("list", { name: "References" });
    expect(within(strip).getByRole("img", { name: /Guide reference: palette-swatch/ })).toBeTruthy();
  });

  test("a thumbnail in the strip leads to that reference on the brief and references page", async () => {
    await renderSheet("01");
    const strip = await screen.findByRole("list", { name: "References" });
    expect(within(strip).getByRole("link").getAttribute("href")).toBe("/w/demo/references/palette-swatch");
  });

  test("a retired reference is left out of the strip and of the header's count", async () => {
    await renderSheet("01", (session) => {
      const entry = session.session.references?.references[0];
      if (entry) {
        entry.retired_at = "2026-12-01T11:00:00.000Z";
      }
    });
    expect(await screen.findByRole("link", { name: "Brief and references, 0 references" })).toBeTruthy();
    expect(screen.queryByRole("list", { name: "References" })).toBeNull();
  });

  test("the selected design can be made a reference from the sheet", async () => {
    const { client } = await renderSheet("02");
    fireEvent.click(await screen.findByRole("button", { name: "Use R2 V-01 as reference" }));
    fireEvent.click(screen.getByRole("button", { name: "ADD REFERENCE" }));
    await screen.findByText(/R2 V-01 is now a reference/);
    expect(client.sessions.get(DEMO_SESSION_ID)?.session.references?.references[1]?.id).toBe("r02-v01");
  });

  test("the header links to the brief and references and says how many references there are", async () => {
    await renderSheet("01");
    const link = await screen.findByRole("link", { name: "Brief and references, 1 reference" });
    expect(link.getAttribute("href")).toBe("/w/demo/references");
  });

  test("tiles show the rendered image", async () => {
    await renderSheet("01");
    await screen.findByRole("button", { name: "Open V-01" });
    const image = document.querySelector("[data-variant-number='1'] img");
    expect(image?.getAttribute("src")).toBeTruthy();
  });

  test("a judged round says it was sent and shows the agent summary and the person's note", async () => {
    await renderSheet("01");
    expect(await screen.findByText("SENT TO AGENT", { selector: "span[role=status]" })).toBeTruthy();
    expect(screen.getByText(/Three layouts to find the structure first/)).toBeTruthy();
    expect(screen.getByText("Split is closest; the headline needs more weight.")).toBeTruthy();
  });

  test("a judged round links to the round made from it instead of offering to send", async () => {
    await renderSheet("01");
    const next = await screen.findByRole("link", { name: /Next round R2/ });
    expect(next.getAttribute("href")).toContain("02");
    expect(screen.queryByRole("button", { name: "Send to agent" })).toBeNull();
  });

  test("a ready round counts its designs and offers Send to agent", async () => {
    const { navigate } = await renderSheet("02");
    expect(await screen.findByText("02 DESIGNS")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: /Send to agent/ }));
    expect(navigate).toHaveBeenCalledWith({ name: "send", workspaceId: DEMO_SESSION_ID, roundId: "02" });
  });

  test("a rendering round counts the variants so far in a live region and cannot be sent", async () => {
    await renderSheet("02", markRoundTwoRendering);
    const state = await screen.findByText("AGENT RENDERING · 02 SO FAR");
    expect(state.closest("[aria-live]")?.getAttribute("aria-live")).toBe("polite");
    expect(screen.queryByRole("button", { name: /Send to agent/ })).toBeNull();
  });

  test("a rendering round with no variants waits for the agent's first image", async () => {
    await renderSheet("02", (session) => {
      markRoundTwoRendering(session);
      roundTwoOf(session).variants = [];
    });
    expect(await screen.findByText("Waiting for the agent's first image")).toBeTruthy();
  });

  test("a variant that lands while rendering appears without a reload", async () => {
    const { client } = await renderSheet("02", markRoundTwoRendering);
    await screen.findByText("AGENT RENDERING · 02 SO FAR");
    const session = client.sessions.get(DEMO_SESSION_ID);
    if (!session) {
      throw new Error("Demo session missing.");
    }
    const round = roundTwoOf(session);
    const first = round.variants[0];
    if (!first) {
      throw new Error("Fixture round 02 has no variants.");
    }
    await act(async () => {
      round.variants = [...round.variants, { ...first, id: "v03", number: 3 }];
      client.emitChange(DEMO_SESSION_ID);
    });
    expect(await screen.findByText("AGENT RENDERING · 03 SO FAR")).toBeTruthy();
  });

  test("the Marked filter shows only variants with regions", async () => {
    await renderSheet("01");
    fireEvent.click(await screen.findByRole("button", { name: "MARKED · 2" }));
    expect(shownVariantNumbers()).toEqual([2, 3]);
  });

  test("the M key toggles marked only", async () => {
    await renderSheet("01");
    await screen.findByRole("button", { name: "Open V-01" });
    fireEvent.keyDown(window, { key: "m" });
    expect(screen.queryByRole("button", { name: "Open V-01" })).toBeNull();
    fireEvent.keyDown(window, { key: "m" });
    expect(screen.getByRole("button", { name: "Open V-01" })).toBeTruthy();
  });

  test("opening a tile goes to inspect", async () => {
    const { navigate } = await renderSheet("01");
    fireEvent.click(await screen.findByRole("button", { name: "Open V-02" }));
    expect(navigate).toHaveBeenCalledWith({
      name: "inspect",
      workspaceId: DEMO_SESSION_ID,
      roundId: roundOne,
      variantId: "01-v02",
    });
  });

  test("returning restores the filter and focuses the tile that was opened", async () => {
    const first = await renderSheet("01");
    fireEvent.click(await screen.findByRole("button", { name: "MARKED · 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Open V-03" }));
    first.unmount();

    await renderSheet("01", undefined, first);
    await screen.findByRole("button", { name: "Open V-03" });
    expect(screen.queryByRole("button", { name: "Open V-01" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open V-03" }));
  });

  test("an empty Marked filter on a round with designs says nothing is marked", async () => {
    await renderSheet("02");
    fireEvent.click(await screen.findByRole("button", { name: "MARKED · 0" }));
    expect(screen.getByText("Nothing marked yet")).toBeTruthy();
  });

  test("a missing round shows not-found with a link home", async () => {
    await renderSheet("99");
    expect(await screen.findByText("This round was not found")).toBeTruthy();
    expect(
      within(document.body).getAllByRole("link", { name: "Back to home" })[0]?.getAttribute("href"),
    ).toBe("/");
  });
});

describe("culling a ready round from the keyboard", () => {
  beforeEach(() => window.sessionStorage.clear());

  test("the first design is current, the keys are listed and every tile has labelled controls", async () => {
    await renderSheet("02", withRoundTwoVariants(4));
    await screen.findByRole("button", { name: "Open V-01" });
    expect(currentVariantNumber()).toBe(1);
    const hint = screen.getByText(/marked only/);
    expect(hint.textContent).toMatch(/move.*P.*pick.*X.*reject.*open.*M.*marked only/);
    for (const label of ["V-01", "V-02", "V-03", "V-04"]) {
      expect(flagControl("Pick", label).getAttribute("aria-pressed")).toBe("false");
      expect(flagControl("Reject", label).getAttribute("aria-pressed")).toBe("false");
    }
  });

  test("the arrows move the current design and take focus with it", async () => {
    await renderSheet("02", withRoundTwoVariants(4));
    await screen.findByRole("button", { name: "Open V-01" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(currentVariantNumber()).toBe(3);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open V-03" }));
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(currentVariantNumber()).toBe(2);
    // Nothing lies before the first design.
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(currentVariantNumber()).toBe(1);
  });

  test("P and X flag the current design, the same key clears it, and nothing else changes", async () => {
    const { client } = await renderSheet("02", withRoundTwoVariants(4));
    await screen.findByRole("button", { name: "Open V-01" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "p" });
    await waitFor(() => expect(flagOf("V-02")).toBe("pick"));
    // A reject on a picked design replaces the pick.
    fireEvent.keyDown(window, { key: "X" });
    await waitFor(() => expect(flagOf("V-02")).toBe("reject"));
    expect(currentVariantNumber()).toBe(2);
    await waitFor(() =>
      expect(client.putLog.at(-1)?.judgments).toMatchObject({
        flags: [{ variant_id: "v02", flag: "reject" }],
        regions: [],
        judgments: [],
      }),
    );
    fireEvent.keyDown(window, { key: "x" });
    await waitFor(() => expect(flagOf("V-02")).toBeNull());
    await waitFor(() => expect(client.putLog.at(-1)?.judgments.flags).toEqual([]));
  });

  test("the controls on a tile flag that design and make it current", async () => {
    await renderSheet("02", withRoundTwoVariants(4));
    await screen.findByRole("button", { name: "Open V-01" });
    fireEvent.focus(flagControl("Reject", "V-03"));
    fireEvent.click(flagControl("Reject", "V-03"));
    await waitFor(() => expect(flagOf("V-03")).toBe("reject"));
    expect(currentVariantNumber()).toBe(3);
  });

  test("Enter and Space open the current design", async () => {
    const { navigate } = await renderSheet("02", withRoundTwoVariants(4));
    await screen.findByRole("button", { name: "Open V-01" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(window, { key: "Enter" });
    expect(navigate).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: "inspect", variantId: "02-v02" }),
    );
    fireEvent.keyDown(window, { key: " " });
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  test("the filters count picked, rejected, unflagged and marked designs", async () => {
    await renderSheet("02", withRoundTwoVariants(4));
    await screen.findByRole("button", { name: "ALL · 4" });
    fireEvent.keyDown(window, { key: "p" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "x" });
    await screen.findByRole("button", { name: "REJECTED · 1" });
    for (const label of ["ALL · 4", "PICKED · 1", "UNFLAGGED · 2", "MARKED · 0"]) {
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }
    fireEvent.click(screen.getByRole("button", { name: "PICKED · 1" }));
    expect(shownVariantNumbers()).toEqual([1]);
    fireEvent.click(screen.getByRole("button", { name: "REJECTED · 1" }));
    expect(shownVariantNumbers()).toEqual([2]);
    fireEvent.click(screen.getByRole("button", { name: "UNFLAGGED · 2" }));
    expect(shownVariantNumbers()).toEqual([3, 4]);
  });

  test("a design flagged out of the filter hands over to the next one, then the previous, then the filter", async () => {
    await renderSheet("02", withRoundTwoVariants(3));
    fireEvent.click(await screen.findByRole("button", { name: "UNFLAGGED · 3" }));
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(currentVariantNumber()).toBe(2);
    // V-02 leaves: the next one, V-03, is current.
    fireEvent.keyDown(window, { key: "p" });
    await waitFor(() => expect(shownVariantNumbers()).toEqual([1, 3]));
    expect(currentVariantNumber()).toBe(3);
    // V-03 was the last: the previous one, V-01, is current.
    fireEvent.keyDown(window, { key: "x" });
    await waitFor(() => expect(shownVariantNumbers()).toEqual([1]));
    expect(currentVariantNumber()).toBe(1);
    // Nothing is left: focus goes to the filter.
    fireEvent.keyDown(window, { key: "x" });
    expect(await screen.findByText("Every design has a flag")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "UNFLAGGED · 0" }));
  });

  test("the keys are ignored in a text field and with Ctrl, Alt or Meta held", async () => {
    const { client } = await renderSheet("02", withRoundTwoVariants(4));
    await screen.findByRole("button", { name: "Open V-01" });
    const field = document.body.appendChild(document.createElement("textarea"));
    field.focus();
    for (const key of ["p", "x", "ArrowRight", "m"]) {
      fireEvent.keyDown(field, { key });
    }
    field.remove();
    for (const modifier of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
      fireEvent.keyDown(window, { key: "p", ...modifier });
      fireEvent.keyDown(window, { key: "ArrowRight", ...modifier });
    }
    expect(currentVariantNumber()).toBe(1);
    expect(shownVariantNumbers()).toEqual([1, 2, 3, 4]);
    expect(flagOf("V-01")).toBeNull();
    expect(client.putLog).toEqual([]);
  });

  test("returning from a design restores the filter and the current design", async () => {
    const first = await renderSheet("02", withRoundTwoVariants(4));
    await screen.findByRole("button", { name: "Open V-01" });
    for (const key of ["ArrowRight", "p", "ArrowRight", "p"]) {
      fireEvent.keyDown(window, { key });
    }
    fireEvent.click(await screen.findByRole("button", { name: "PICKED · 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Open V-03" }));
    first.unmount();

    await renderSheet("02", undefined, first);
    await screen.findByRole("button", { name: "Open V-03" });
    expect(shownVariantNumbers()).toEqual([2, 3]);
    expect(currentVariantNumber()).toBe(3);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open V-03" }));
  });

  test("a flag that could not be saved says so on its own tile, and a retry saves it once", async () => {
    const { client } = await renderSheet("02", withRoundTwoVariants(4));
    await screen.findByRole("button", { name: "Open V-01" });
    client.failWritesWith = "Disk full";
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "x" });
    const fault = await within(tileOf("V-02")).findByRole("alert");
    expect(fault.textContent).toContain("NOT SAVED");
    expect(within(tileOf("V-01")).queryByRole("alert")).toBeNull();
    // The flag stays on screen while it waits.
    expect(flagOf("V-02")).toBe("reject");

    client.failWritesWith = null;
    fireEvent.click(within(tileOf("V-02")).getByRole("button", { name: "RETRY" }));
    await waitFor(() => expect(within(tileOf("V-02")).queryByRole("alert")).toBeNull());
    expect(client.putLog.at(-1)?.judgments.flags).toEqual([{ variant_id: "v02", flag: "reject" }]);
  });
});

describe("flags on a round that cannot take them", () => {
  beforeEach(() => window.sessionStorage.clear());

  test("a judged round shows its flags and refuses changes", async () => {
    const { client } = await renderSheet("01", (session) => {
      const judgments = session.rounds[0]?.judgments;
      if (judgments) {
        judgments.flags = [{ variant_id: "v02", flag: "pick" }];
      }
    });
    await screen.findByRole("button", { name: "PICKED · 1" });
    expect(flagOf("V-02")).toBe("pick");
    expect((flagControl("Pick", "V-02") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(window, { key: "x" });
    fireEvent.click(flagControl("Reject", "V-01"));
    expect(flagOf("V-01")).toBeNull();
    expect(client.putLog).toEqual([]);
    expect(screen.getByText(/marked only/).textContent).not.toMatch(/pick/);
  });

  test("a rendering round has no flag controls", async () => {
    await renderSheet("02", markRoundTwoRendering);
    await screen.findByRole("button", { name: "Open V-01" });
    expect(screen.queryByRole("button", { name: "Pick V-01" })).toBeNull();
  });
});

// === HELPERS ===

function tileOf(label: string): HTMLElement {
  const tile = screen.getByRole("button", { name: `Open ${label}` }).closest("[data-variant-number]");
  if (!(tile instanceof HTMLElement)) {
    throw new Error(`No tile for ${label}.`);
  }
  return tile;
}

function flagControl(action: "Pick" | "Reject", label: string): HTMLElement {
  return screen.getByRole("button", { name: `${action} ${label}` });
}

function flagOf(label: string): string | null {
  return tileOf(label).getAttribute("data-flag");
}

function currentVariantNumber(): number | null {
  const current = document.querySelector("[data-variant-number][data-selected]");
  return current ? Number(current.getAttribute("data-variant-number")) : null;
}

/** Round 02 with `count` variants, copied from its first. */
function withRoundTwoVariants(count: number) {
  return (session: MemorySession) => {
    const round = roundTwoOf(session);
    const first = round.variants[0];
    if (!first) {
      throw new Error("Fixture round 02 has no variants.");
    }
    round.variants = Array.from({ length: count }, (_, index) => ({
      ...first,
      id: `v${String(index + 1).padStart(2, "0")}`,
      number: index + 1,
    }));
    round.round = { ...round.round, variant_count: count };
  };
}

function shownVariantNumbers(): number[] {
  return [...document.querySelectorAll("[data-variant-number]")].map((tile) =>
    Number(tile.getAttribute("data-variant-number")),
  );
}

function roundTwoOf(session: MemorySession) {
  const round = session.rounds[1];
  if (!round) {
    throw new Error("Fixture has no round 02.");
  }
  return round;
}

function markRoundTwoRendering(session: MemorySession) {
  roundTwoOf(session).round.status = "rendering";
}

type DemoServices = Awaited<ReturnType<typeof openDemoServices>>;

async function renderSheet(
  roundId: string,
  edit?: (session: MemorySession) => void,
  existing?: DemoServices,
) {
  const opened = existing ?? (await openDemoServices(edit));
  const navigate = vi.fn();
  const view = renderWithServices(
    opened.services,
    <ContactSheetScreen
      route={{ name: "sheet", workspaceId: DEMO_SESSION_ID, roundId }}
      navigate={navigate}
    />,
  );
  return { ...view, ...opened, navigate };
}
