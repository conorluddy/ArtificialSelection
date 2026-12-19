import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { asId, type RegionId, type VariantId } from "../domain/ids";
import { openDemoServices, renderWithServices } from "../session/testing";
import { SaveStatus } from "./SaveStatus";

describe("SaveStatus", () => {
  test("a failed save stays visible until a retry succeeds", async () => {
    const { services, client } = await openDemoServices();
    client.failWritesWith = "The studio server stopped.";
    renderWithServices(services, <SaveStatus saves={services.repository.saves} />);
    await services.repository.saveRegion({
      id: asId<RegionId>("m-09"),
      variantId: asId<VariantId>("02-v01"),
      rect: { xPx: 0, yPx: 0, widthPx: 10, heightPx: 10 },
      elementLabel: null,
    });
    expect((await screen.findByRole("alert")).textContent).toContain("The studio server stopped.");
    client.failWritesWith = null;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("SAVED"));
  });
});
