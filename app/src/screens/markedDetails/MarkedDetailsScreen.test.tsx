import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openDemoServices, renderWithServices } from "../../session/testing";
import { MarkedDetailsScreen } from "./MarkedDetailsScreen";

async function renderScreen(edit?: Parameters<typeof openDemoServices>[0], navigate = vi.fn()) {
  const { services, client } = await openDemoServices(edit);
  const view = renderWithServices(
    services,
    <MarkedDetailsScreen route={{ name: "marked", workspaceId: "demo" }} navigate={navigate} />,
  );
  return { ...view, client, navigate };
}

describe("MarkedDetailsScreen", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });
  afterEach(cleanup);

  test("shows marks from every round with their notes", async () => {
    await renderScreen();
    expect(await screen.findByText("Good split, headline too light.")).toBeTruthy();
    const typography = screen.getByRole("region", { name: "Typography" });
    expect(within(typography).getByText(/M-01/)).toBeTruthy();
  });

  test("a judgment's stars are announced as its category, then its rating", async () => {
    await renderScreen();
    expect(await screen.findByRole("group", { name: /^Typography: 4 of 5/ })).toBeTruthy();
  });

  test("has no per-judgment send checkboxes", async () => {
    await renderScreen();
    await screen.findByText("Good split, headline too light.");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  test("regions and judgments are counted separately", async () => {
    await renderScreen();
    expect(await screen.findByText(/02 REGIONS · 02 JUDGMENTS/)).toBeTruthy();
  });

  test("the positive filter hides negative judgments", async () => {
    await renderScreen();
    await screen.findByText("Good split, headline too light.");
    fireEvent.click(screen.getByRole("button", { name: "− NEG" }));
    expect(screen.queryByText("Good split, headline too light.")).toBeNull();
  });

  test("Send to agent opens the send screen for the latest ready round", async () => {
    const { navigate } = await renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "Send to agent" }));
    expect(navigate).toHaveBeenCalledWith({ name: "send", workspaceId: "demo", roundId: "02" });
  });

  test("there is nothing to send once the latest round is judged", async () => {
    await renderScreen((session) => {
      const latest = session.rounds[session.rounds.length - 1];
      if (latest) {
        latest.round.status = "judged";
      }
    });
    await screen.findByText("Good split, headline too light.");
    expect(screen.queryByRole("button", { name: "Send to agent" })).toBeNull();
  });

  test("filters survive leaving and coming back", async () => {
    const first = await renderScreen();
    fireEvent.click(await screen.findByRole("button", { name: "+ POS" }));
    first.unmount();
    await renderScreen();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "+ POS" }).getAttribute("aria-pressed")).toBe("true"),
    );
  });
});
