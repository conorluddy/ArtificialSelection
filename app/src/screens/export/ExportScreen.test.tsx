import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { DEMO_SESSION_ID, openDemoServices, renderWithServices } from "../../session/testing";
import { ExportScreen } from "./ExportScreen";

const ROUTE = { name: "export", workspaceId: "demo", roundId: "02", variantId: "02-v01" } as const;
const IMAGE_URL = "/__selection/sessions/demo/rounds/02/variants/v01.png";

async function openExport() {
  const { services } = await openDemoServices();
  const navigate = vi.fn();
  renderWithServices(services, <ExportScreen route={ROUTE} navigate={navigate} />);
  return { navigate };
}

// jsdom's Blob does not satisfy the Response constructor, so the response is a plain stand-in.
function fakeResponse(status: number) {
  return { ok: status === 200, status, blob: async () => new Blob(["png"], { type: "image/png" }) };
}

describe("ExportScreen", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn(async () => fakeResponse(200));
    vi.stubGlobal("fetch", fetchMock);
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test("the file name identifies the session, round and variant, with the image's extension", async () => {
    await openExport();
    expect(await screen.findByText("Poster-study-R2-V-01.png")).toBeTruthy();
    expect(screen.getByText("640 × 400 PX")).toBeTruthy();
    expect(DEMO_SESSION_ID).toBe("demo");
  });

  test("downloading fetches the rendered image and hands the browser that blob", async () => {
    await openExport();
    fireEvent.click(await screen.findByRole("button", { name: /Download image/ }));
    await screen.findByText("◆ DOWNLOADED");
    expect(fetchMock).toHaveBeenCalledWith(IMAGE_URL);
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
  });

  test("a failed fetch shows the error and retry succeeds", async () => {
    fetchMock.mockResolvedValueOnce(fakeResponse(404));
    await openExport();
    fireEvent.click(await screen.findByRole("button", { name: /Download image/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("404");
    fireEvent.click(screen.getByRole("button", { name: /Retry export/ }));
    await waitFor(() => expect(screen.getByText("◆ DOWNLOADED")).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("an unknown variant says so and links back to the sheet", async () => {
    const { services } = await openDemoServices();
    renderWithServices(
      services,
      <ExportScreen route={{ ...ROUTE, variantId: "02-v99" }} navigate={vi.fn()} />,
    );
    expect(await screen.findByText(/not in this round/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to the sheet" }).getAttribute("href")).toBe("/w/demo/r/02");
  });

  test("escape goes back to inspect for the same variant", async () => {
    const { navigate } = await openExport();
    await screen.findByText("Poster-study-R2-V-01.png");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ name: "inspect", roundId: "02" }));
  });
});
