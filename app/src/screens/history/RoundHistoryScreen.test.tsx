import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { DEMO_SESSION_ID, openDemoServices, renderWithServices } from "../../session/testing";
import { RoundHistoryScreen } from "./RoundHistoryScreen";

async function openHistory(edit?: Parameters<typeof openDemoServices>[0]) {
  const { services } = await openDemoServices(edit);
  const navigate = vi.fn();
  renderWithServices(
    services,
    <RoundHistoryScreen route={{ name: "history", workspaceId: DEMO_SESSION_ID }} navigate={navigate} />,
  );
  await screen.findByRole("list", { name: "Rounds, oldest first" });
  return { navigate };
}

function rowOf(roundLabel: string): HTMLElement {
  const row = screen
    .getAllByRole("button")
    .find((button) => new RegExp(`^■${roundLabel}(?!\\d)`).test(button.textContent ?? ""));
  if (!row) {
    throw new Error(`No row for ${roundLabel}`);
  }
  return row;
}

describe("RoundHistoryScreen", () => {
  test("rounds are listed with status, design count and mark count", async () => {
    await openHistory();
    expect(rowOf("R1").textContent).toMatch(/JUDGED · 3 DESIGNS · ◆ 02/);
    expect(rowOf("R2").textContent).toMatch(/READY · 2 DESIGNS · ◆ 00/);
  });

  test("rounds are listed oldest first", async () => {
    await openHistory();
    const items = within(screen.getByRole("list", { name: "Rounds, oldest first" })).getAllByRole("listitem");
    expect(items[0]?.textContent).toContain("R1");
    expect(items[1]?.textContent).toContain("R2");
  });

  test("the latest round is current and selected first", async () => {
    await openHistory();
    expect(within(rowOf("R2")).getByText("CURRENT")).toBeTruthy();
    expect(within(rowOf("R1")).queryByText("CURRENT")).toBeNull();
    expect(rowOf("R2").getAttribute("aria-current")).toBe("true");
  });

  test("the selected round shows the agent's summary and variant limit", async () => {
    await openHistory();
    const panel = screen.getByRole("region", { name: "R2 summary" });
    expect(within(panel).getByText(/Narrowed to the split layout/)).toBeTruthy();
    expect(within(panel).getByText("6")).toBeTruthy();
  });

  test("selecting a judged round shows the person's note", async () => {
    await openHistory();
    fireEvent.click(rowOf("R1"));
    const panel = screen.getByRole("region", { name: "R1 summary" });
    expect(within(panel).getByText("Split is closest; the headline needs more weight.")).toBeTruthy();
  });

  test("a round shows the direction it was sent with, and none for a round sent before directions", async () => {
    await openHistory((session) => {
      const first = session.rounds[0];
      if (first?.round.status === "judged") {
        first.round = { ...first.round, next_direction: "refine" };
      }
    });
    const directionOf = (panel: HTMLElement) =>
      within(panel).getByText("DIRECTION").nextElementSibling?.textContent;
    fireEvent.click(rowOf("R1"));
    expect(directionOf(screen.getByRole("region", { name: "R1 summary" }))).toBe("Refine");
    fireEvent.click(rowOf("R2"));
    expect(directionOf(screen.getByRole("region", { name: "R2 summary" }))).toBe("None");
  });

  test("an old breadth sentence in a note is shown as written and gives no direction", async () => {
    const sentence = "For the next round, explore new directions rather than refining these.";
    await openHistory((session) => {
      const first = session.rounds[0];
      if (first?.round.status === "judged") {
        first.round = { ...first.round, person_note: sentence };
      }
    });
    fireEvent.click(rowOf("R1"));
    const panel = screen.getByRole("region", { name: "R1 summary" });
    expect(within(panel).getByText(sentence)).toBeTruthy();
    expect(within(panel).getByText("DIRECTION").nextElementSibling?.textContent).toBe("None");
  });

  test("a round lists the judgments it acted on", async () => {
    await openHistory();
    const panel = screen.getByRole("region", { name: "R2 summary" });
    expect(within(panel).getByText("JUDGMENTS ACTED ON · 02")).toBeTruthy();
    expect(within(panel).getAllByRole("listitem")).toHaveLength(2);
    expect(within(panel).getByRole("link", { name: /Inspect V-02 in R1/ })).toBeTruthy();
  });

  test("the first round acted on no judgments and was made from nothing", async () => {
    await openHistory();
    fireEvent.click(rowOf("R1"));
    const panel = screen.getByRole("region", { name: "R1 summary" });
    expect(within(panel).getByText("JUDGMENTS ACTED ON · 00")).toBeTruthy();
    expect(within(panel).queryByText("MADE FROM")).toBeNull();
  });

  test("Open sheet goes to the selected round's sheet", async () => {
    const { navigate } = await openHistory();
    fireEvent.click(screen.getByRole("button", { name: /Open sheet/ }));
    expect(navigate).toHaveBeenCalledWith({ name: "sheet", workspaceId: DEMO_SESSION_ID, roundId: "02" });
  });

  test("rounds start from the agent, so there is no New round button", async () => {
    await openHistory();
    expect(screen.queryByRole("button", { name: /New round/ })).toBeNull();
  });

  test("a rendering round says the agent is still working", async () => {
    await openHistory((session) => {
      const second = session.rounds[1];
      if (second) {
        second.round.status = "rendering";
      }
    });
    expect(rowOf("R2").textContent).toContain("RENDERING");
  });
});
