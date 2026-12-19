import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import type { WorkspaceId } from "../../domain/ids";
import { fail } from "../../domain/result";
import type { StudioServices } from "../../services/StudioServices";
import type { StudioRepository } from "../../session/repository.types";
import { DEMO_SESSION_ID, openDemoServices, renderWithServices, unwrap } from "../../session/testing";
import { CategorySettingsScreen } from "./CategorySettingsScreen";

const workspaceId: WorkspaceId = DEMO_SESSION_ID;

async function openScreen(wrap: <T extends StudioRepository>(repository: T) => T = (r) => r) {
  const { services } = await openDemoServices();
  const wrapped: StudioServices = { ...services, repository: wrap(services.repository) };
  renderWithServices(
    wrapped,
    <CategorySettingsScreen route={{ name: "categories", workspaceId }} navigate={() => undefined} />,
  );
  await screen.findByRole("list", { name: "Active categories" });
  return services.repository;
}

// The fixture's judgments name Typography under another ID; it is matched to the default by name.
function editSnapshotTypography(): HTMLElement {
  return screen.getByRole("button", { name: "Edit Typography" });
}

function activeNames(): string[] {
  const list = screen.getByRole("list", { name: "Active categories" });
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item.querySelector("span:nth-of-type(2)")?.textContent ?? "");
}

async function createCategory(name: string, guidance: string) {
  fireEvent.click(screen.getByRole("button", { name: "+ New category" }));
  fireEvent.change(screen.getByLabelText("Display name"), { target: { value: name } });
  fireEvent.change(screen.getByLabelText("What to look for"), { target: { value: guidance } });
  fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
}

describe("category settings", () => {
  test("says the categories are kept in this browser", async () => {
    await openScreen();
    expect(screen.getByText(/kept in this browser/)).toBeTruthy();
  });

  test("a new category joins the end of the list", async () => {
    await openScreen();
    await createCategory("Make it pop", "One strong focal point.");
    await waitFor(() => expect(activeNames()).toContain("Make it pop"));
    expect(activeNames().at(-1)).toBe("Make it pop");
  });

  test("a duplicate name is refused with a message", async () => {
    await openScreen();
    const before = activeNames().length;
    await createCategory("colour", "x");
    expect((await screen.findByRole("alert")).textContent).toContain("already a category");
    expect(activeNames()).toHaveLength(before);
  });

  test("archiving moves a category to the archived list and restoring brings it back", async () => {
    await openScreen();
    fireEvent.click(screen.getByRole("button", { name: "Edit Spacing" }));
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    const archived = await screen.findByRole("list", { name: "Archived categories" });
    expect(within(archived).getByText("Spacing")).toBeTruthy();
    expect(activeNames()).not.toContain("Spacing");

    fireEvent.click(screen.getByRole("button", { name: "Restore Spacing" }));
    await waitFor(() => expect(activeNames()).toContain("Spacing"));
  });

  test("keyboard reorder persists the order", async () => {
    const repository = await openScreen();
    const first = activeNames()[0] ?? "";
    const second = activeNames()[1] ?? "";
    fireEvent.keyDown(screen.getByRole("button", { name: `Reorder ${second}` }), {
      key: "ArrowUp",
      altKey: true,
    });
    await waitFor(() => expect(activeNames().slice(0, 2)).toEqual([second, first]));
    const stored = unwrap(await repository.listCategories(workspaceId)).map((category) => category.name);
    expect(stored.slice(0, 2)).toEqual([second, first]);
  });

  test("judgments the agent was sent are counted against their category", async () => {
    await openScreen();
    fireEvent.click(editSnapshotTypography());
    expect(screen.getByText("Renaming keeps its 1 existing judgment attached.")).toBeTruthy();
  });

  test("a failed save keeps the edit and offers a retry", async () => {
    let shouldFail = true;
    await openScreen((real) => ({
      ...real,
      saveCategory: (category) =>
        shouldFail
          ? Promise.resolve(fail("server-failed", "Disk is full.", true))
          : real.saveCategory(category),
    }));
    await createCategory("Make it pop", "Loud.");
    expect((await screen.findByRole("alert")).textContent).toContain("Disk is full.");
    expect((screen.getByLabelText("Display name") as HTMLInputElement).value).toBe("Make it pop");
    shouldFail = false;
    fireEvent.click(screen.getByRole("button", { name: /Retry save/ }));
    await waitFor(() => expect(activeNames()).toContain("Make it pop"));
  });

  test("guidance history lists the wording a past round was sent", async () => {
    await openScreen();
    fireEvent.click(editSnapshotTypography());
    const history = screen.getByRole("region", { name: "Guidance history" });
    expect(within(history).getByText(/Uses the wording above/)).toBeTruthy();
    expect(within(history).getByText(/Weight, size and spacing of the headline\./).textContent).toContain(
      "Kept as supplied",
    );
  });
});
