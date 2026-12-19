import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { SessionServicesProvider } from "../services/StudioServices";
import { createMemorySessionClient } from "../session/memorySessionClient";
import { memoryStorage, readDemoSession } from "../session/testing";
import { ThemeProvider } from "../theme/ThemeContext";
import { SessionFaultView } from "./SessionFaultView";

function renderSession(session: ReturnType<typeof readDemoSession>) {
  const client = createMemorySessionClient([session]);
  render(
    <ThemeProvider>
      <SessionServicesProvider
        sessionId="demo"
        client={client}
        storage={memoryStorage()}
        failure={(error) => <p>{error.message}</p>}
        damaged={(issues) => <SessionFaultView sessionId="demo" issues={issues} navigate={vi.fn()} />}
      >
        <p>normal screen</p>
      </SessionServicesProvider>
    </ThemeProvider>,
  );
}

describe("a damaged session folder", () => {
  test("shows each issue's file, path, message and suggestion instead of the screen", async () => {
    const session = readDemoSession();
    session.session.brief = null;
    session.session.issues = [
      {
        code: "STUDIO_SCHEMA_INVALID",
        message: "canvas.width_px: expected a number between 16 and 8192.",
        retryable: false,
        file: "brief.json",
        path: "/canvas/width_px",
        suggestion: "Set canvas.width_px to a whole number of pixels, such as 640.",
      },
    ];
    renderSession(session);

    expect(await screen.findByRole("heading", { name: "This session folder has problems" })).toBeTruthy();
    expect(screen.getByText(/brief\.json at \/canvas\/width_px/)).toBeTruthy();
    expect(screen.getByText(/expected a number between 16 and 8192/)).toBeTruthy();
    expect(screen.getByText(/Set canvas\.width_px to a whole number/)).toBeTruthy();
    expect(screen.queryByText("normal screen")).toBeNull();
  });

  test("a valid session shows its screens", async () => {
    renderSession(readDemoSession());
    expect(await screen.findByText("normal screen")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /problems/ })).toBeNull();
  });
});
