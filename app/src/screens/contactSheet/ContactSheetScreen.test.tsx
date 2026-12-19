import { act, fireEvent, screen, within } from "@testing-library/react";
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

// === HELPERS ===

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
