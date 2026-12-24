import { ROUND_DIRECTIONS } from "@session/contract";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { DEMO_SESSION_ID, openDemoServices, renderWithServices } from "../../session/testing";
import { SendToAgentScreen } from "./SendToAgentScreen";

function renderSend(services: Awaited<ReturnType<typeof openDemoServices>>["services"], roundId: string) {
  return renderWithServices(
    services,
    <SendToAgentScreen route={{ name: "send", workspaceId: DEMO_SESSION_ID, roundId }} navigate={vi.fn()} />,
  );
}

const direction = (label: string) => screen.getByRole("button", { name: label }) as HTMLButtonElement;
const isChosen = (label: string) => direction(label).getAttribute("aria-pressed") === "true";

describe("SendToAgentScreen", () => {
  test("sending a ready round with a note judges it on the server", async () => {
    const { services, client } = await openDemoServices();
    renderSend(services, "02");
    fireEvent.change(await screen.findByLabelText(/Note on the whole round/), {
      target: { value: "Go bolder" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Send to agent/ }));
    await waitFor(() =>
      expect(client.sessions.get(DEMO_SESSION_ID)?.rounds[1]?.round).toMatchObject({
        status: "judged",
        person_note: "Go bolder",
      }),
    );
  });

  test("tapping presets writes their sentences into the note, which is what the agent is sent", async () => {
    const { services, client } = await openDemoServices();
    renderSend(services, "02");
    const note = (await screen.findByLabelText(/Note on the whole round/)) as HTMLTextAreaElement;
    fireEvent.change(note, { target: { value: "V-01 is closest." } });
    fireEvent.click(screen.getByRole("button", { name: "More variants" }));
    fireEvent.click(screen.getByRole("button", { name: "Fewer variants" }));
    expect(screen.getByRole("button", { name: "Fewer variants" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "More variants" }).getAttribute("aria-pressed")).toBe("false");
    expect(note.value).toBe("V-01 is closest. For the next round, make 3 variants.");
    fireEvent.click(screen.getByRole("button", { name: /Send to agent/ }));
    await waitFor(() =>
      expect(client.sessions.get(DEMO_SESSION_ID)?.rounds[1]?.round).toMatchObject({
        status: "judged",
        person_note: note.value,
        next_direction: null,
      }),
    );
  });

  test("the four directions are offered on one row, none chosen, and no breadth presets", async () => {
    const { services } = await openDemoServices();
    renderSend(services, "02");
    await screen.findByLabelText(/Note on the whole round/);
    for (const { label, instruction } of ROUND_DIRECTIONS) {
      expect(direction(label).getAttribute("aria-pressed")).toBe("false");
      expect(direction(label).title).toBe(instruction);
    }
    expect(screen.getByText(/None chosen/)).toBeTruthy();
    for (const label of ["Go wider", "Narrow down", "Nearly there"]) {
      expect(screen.queryByRole("button", { name: label })).toBeNull();
    }
  });

  test("choosing a direction shows what the agent will be told", async () => {
    const { services } = await openDemoServices();
    renderSend(services, "02");
    await screen.findByLabelText(/Note on the whole round/);
    for (const { label, instruction } of ROUND_DIRECTIONS) {
      fireEvent.click(direction(label));
      expect(screen.getByText(instruction)).toBeTruthy();
    }
  });

  test("the chosen direction is sent as a value and the note goes as typed", async () => {
    const { services, client } = await openDemoServices();
    renderSend(services, "02");
    const note = (await screen.findByLabelText(/Note on the whole round/)) as HTMLTextAreaElement;
    fireEvent.change(note, { target: { value: "V-01 is closest." } });
    fireEvent.click(direction("Explore"));
    fireEvent.click(direction("Refine"));
    expect(isChosen("Refine")).toBe(true);
    expect(isChosen("Explore")).toBe(false);
    expect(note.value).toBe("V-01 is closest.");
    fireEvent.click(screen.getByRole("button", { name: /Send to agent/ }));
    await waitFor(() =>
      expect(client.sessions.get(DEMO_SESSION_ID)?.rounds[1]?.round).toMatchObject({
        status: "judged",
        person_note: "V-01 is closest.",
        next_direction: "refine",
      }),
    );
    expect(await screen.findByText(/Direction: Refine\./)).toBeTruthy();
  });

  test("switching and then clearing the direction keeps the typed note and the count preset, and sends none", async () => {
    const { services, client } = await openDemoServices();
    renderSend(services, "02");
    const note = (await screen.findByLabelText(/Note on the whole round/)) as HTMLTextAreaElement;
    fireEvent.change(note, { target: { value: "V-01 is closest." } });
    fireEvent.click(screen.getByRole("button", { name: "Fewer variants" }));
    const typed = note.value;
    fireEvent.click(direction("Explore"));
    fireEvent.click(direction("Refine"));
    // Tapping the chosen direction again clears it.
    fireEvent.click(direction("Refine"));
    expect(ROUND_DIRECTIONS.some(({ label }) => isChosen(label))).toBe(false);
    expect(note.value).toBe(typed);
    expect(screen.getByRole("button", { name: "Fewer variants" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Send to agent/ }));
    await waitFor(() =>
      expect(client.sessions.get(DEMO_SESSION_ID)?.rounds[1]?.round).toMatchObject({
        status: "judged",
        person_note: "V-01 is closest. For the next round, make 3 variants.",
        next_direction: null,
      }),
    );
  });

  test("Polish with no note and no judgments says there is nothing to correct, until a note is typed", async () => {
    // The fixture's round 2 has no judgments yet.
    const { services } = await openDemoServices();
    renderSend(services, "02");
    const note = await screen.findByLabelText(/Note on the whole round/);
    const warning = () => screen.queryByText(/no note and no\s+judgments/);
    expect(warning()).toBeNull();
    fireEvent.click(direction("Refine"));
    expect(warning()).toBeNull();
    fireEvent.click(direction("Polish"));
    expect(warning()).toBeTruthy();
    fireEvent.change(note, { target: { value: "Tighten the headline." } });
    expect(warning()).toBeNull();
  });

  test("a round sent with an old breadth sentence in its note shows the note and no direction", async () => {
    const sentence = "For the next round, explore new directions rather than refining these.";
    const { services } = await openDemoServices((session) => {
      const first = session.rounds[0];
      if (first?.round.status === "judged") {
        first.round = { ...first.round, person_note: sentence };
      }
    });
    renderSend(services, "01");
    const sent = await screen.findByText(new RegExp(sentence));
    expect(sent.textContent).not.toContain("Direction:");
  });

  test("a round already sent says so instead of offering to send again", async () => {
    const { services } = await openDemoServices();
    renderSend(services, "01");
    expect(await screen.findByRole("link", { name: "Open R2 →" })).toBeTruthy();
    const sent = screen
      .getAllByRole("status")
      .find((element) => element.textContent?.includes("with the agent"));
    expect(sent?.textContent).toContain("R1 is with the agent, and it has started R2.");
    expect(screen.queryByRole("button", { name: /Send to agent/ })).toBeNull();
  });

  test("a refused send shows the server's reason", async () => {
    const { services, client } = await openDemoServices();
    client.failWritesWith = "The studio server stopped.";
    renderSend(services, "02");
    fireEvent.click(await screen.findByRole("button", { name: /Send to agent/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("The studio server stopped.");
  });
});
