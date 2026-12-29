import type { ReferenceEntry } from "@session/records";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { DEMO_SESSION_ID, openDemoServices, pngFile, renderWithServices } from "../../session/testing";
import { SessionScreen } from "./SessionScreen";

describe("SessionScreen", () => {
  test("a session with rounds opens its latest sheet", async () => {
    const { services } = await openDemoServices();
    const navigate = vi.fn();
    renderWithServices(
      services,
      <SessionScreen route={{ name: "session", workspaceId: DEMO_SESSION_ID }} navigate={navigate} />,
    );
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(
        { name: "sheet", workspaceId: DEMO_SESSION_ID, roundId: "02" },
        { replace: true },
      ),
    );
  });

  test("a session without rounds shows the brief while the agent prepares round 1", async () => {
    const { services } = await openDemoServices((session) => {
      session.rounds = [];
    });
    renderWithServices(
      services,
      <SessionScreen route={{ name: "session", workspaceId: DEMO_SESSION_ID }} navigate={vi.fn()} />,
    );
    expect(await screen.findByText(/preparing the first round/)).toBeTruthy();
    expect(screen.getByText("Open studio night")).toBeTruthy();
  });

  test("references appear with the brief, grouped by role, with the person's note labelled as theirs", async () => {
    const { services } = await openDemoServices((session) => {
      session.rounds = [];
      const guide: ReferenceEntry = {
        id: "palette-swatch",
        file: "palette-swatch.png",
        role: "guide",
        sha256: "0".repeat(64),
        provenance: { kind: "file", source_path: "inputs/palette-swatch.png" },
        note: null,
        added_at: "2026-12-01T09:00:00.000Z",
      };
      session.session.references = {
        schema_version: "1.0.0",
        references: [{ ...guide, id: "logo", file: "logo.png", role: "fixed", note: "Do not redraw" }, guide],
      };
    });
    renderWithServices(
      services,
      <SessionScreen route={{ name: "session", workspaceId: DEMO_SESSION_ID }} navigate={vi.fn()} />,
    );
    const fixed = await screen.findByRole("region", { name: "fixed references" });
    expect(
      within(fixed)
        .getByRole("img", { name: /Fixed reference: logo/ })
        .getAttribute("src"),
    ).toBe("/__selection/sessions/demo/references/logo.png");
    expect(within(fixed).getByText("Do not redraw")).toBeTruthy();
    expect(within(fixed).getByText("YOUR NOTE")).toBeTruthy();
    const guides = screen.getByRole("region", { name: "guide references" });
    expect(within(guides).getByRole("img", { name: /Guide reference: palette-swatch/ })).toBeTruthy();
  });

  test("before round 1 the person can add a reference here, as on the brief and references page", async () => {
    const { services, client } = await openDemoServices((session) => {
      session.rounds = [];
    });
    renderWithServices(
      services,
      <SessionScreen route={{ name: "session", workspaceId: DEMO_SESSION_ID }} navigate={vi.fn()} />,
    );
    fireEvent.change(await screen.findByLabelText("Image file for a new reference"), {
      target: { files: [pngFile([9, 9, 9], "taste.png")] },
    });
    fireEvent.click(await screen.findByRole("button", { name: "ADD REFERENCE" }));
    expect(await screen.findByRole("button", { name: "Edit taste" })).toBeTruthy();
    expect(client.sessions.get(DEMO_SESSION_ID)?.session.references?.references).toHaveLength(2);
  });
});
