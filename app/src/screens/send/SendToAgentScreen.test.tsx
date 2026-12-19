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
