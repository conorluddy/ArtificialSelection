import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { createMemorySessionClient } from "../../session/memorySessionClient";
import { readDemoSession } from "../../session/testing";
import { ThemeProvider } from "../../theme/ThemeContext";
import { HomeScreen } from "./HomeScreen";

function renderHome(client = createMemorySessionClient([])) {
  const navigate = vi.fn();
  render(
    <ThemeProvider>
      <HomeScreen route={{ name: "home" }} navigate={navigate} client={client} />
    </ThemeProvider>,
  );
  return navigate;
}

function submitName(name: string) {
  fireEvent.change(screen.getByLabelText("Session name"), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: /OPEN/ }));
}

describe("HomeScreen", () => {
  test("explains that the agent starts a session with a brief", () => {
    renderHome();
    expect(screen.getByText(/Ask your agent to start a session/)).toBeTruthy();
    expect(screen.getByText(/canvas size/)).toBeTruthy();
  });

  test("opening a valid session name navigates to it", () => {
    const navigate = renderHome();
    submitName("poster-study");
    expect(navigate).toHaveBeenCalledWith({ name: "session", workspaceId: "poster-study" });
  });

  test("an invalid name shows an accessible error and does not navigate", () => {
    const navigate = renderHome();
    submitName("Poster Study");
    const input = screen.getByLabelText("Session name");
    expect(screen.getByRole("alert").textContent).toContain("lowercase");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id);
    expect(navigate).not.toHaveBeenCalled();
  });

  test("lists recent sessions, each linking to its latest round", async () => {
    const navigate = renderHome(createMemorySessionClient([readDemoSession()]));
    const link = await screen.findByRole("link", { name: /Poster study/ });
    expect(link.textContent).toContain("demo · R2 · READY TO JUDGE");
    fireEvent.click(link);
    expect(navigate).toHaveBeenCalledWith({ name: "sheet", workspaceId: "demo", roundId: "02" });
  });

  test("with no sessions, home shows no recent list", async () => {
    renderHome();
    await Promise.resolve();
    expect(screen.queryByText("RECENT SESSIONS")).toBeNull();
  });
});
