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
    fireEvent.click(screen.getByRole("button", { name: "Go wider" }));
    fireEvent.click(screen.getByRole("button", { name: "Narrow down" }));
    expect(screen.getByRole("button", { name: "Narrow down" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Go wider" }).getAttribute("aria-pressed")).toBe("false");
    expect(note.value).toBe(
      "V-01 is closest. For the next round, refine only what I rated well; no new directions.",
    );
    fireEvent.click(screen.getByRole("button", { name: /Send to agent/ }));
    await waitFor(() =>
      expect(client.sessions.get(DEMO_SESSION_ID)?.rounds[1]?.round).toMatchObject({
        status: "judged",
        person_note: note.value,
      }),
    );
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
