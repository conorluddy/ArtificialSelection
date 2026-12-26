import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { connectAgent } from "../src/mcp/testing.js";
import { solidPng } from "../src/session/testing.js";
import { collectPageErrors, markRegionAndRate } from "./person.js";

// Culling a wide round from the keyboard: a hundred variants, the most a round holds, flagged with P and X,
// filtered to the picks, one of them rejected from the inspect screen, the flags kept through a reload, and the
// agent told which designs were rejected and which were only never looked at.

const SESSION = "e2e-cull";
const VARIANT_COUNT = 100;
const CANVAS = { width_px: 160, height_px: 100 };
/** PRD-0007 requirement 15: a move or a flag shows on the sheet within this long. */
const RESPONSE_LIMIT_MS = 100;

test("a person culls a hundred-variant round from the keyboard and the agent reads the flags", async ({
  page,
}) => {
  const pageErrors = collectPageErrors(page);
  const root = mkdtempSync(join(tmpdir(), "selection-cull-"));
  const agent = await connectAgent({ root, built: true });

  try {
    const opened = await agent.call<{ url: string }>("open_session", {
      session: SESSION,
      brief: {
        title: "Wide round",
        direction: "Anything.",
        required_copy: [],
        canvas: CANVAS,
        max_variants: VARIANT_COUNT,
      },
    });
    await agent.call("start_round", { session: SESSION });
    for (let number = 1; number <= VARIANT_COUNT; number += 1) {
      const imagePath = join(root, `render-${number}.png`);
      writeFileSync(
        imagePath,
        solidPng(CANVAS.width_px, CANVAS.height_px, [number * 2, 90, 220 - number * 2]),
      );
      const added = await agent.call("add_variant", {
        session: SESSION,
        image_path: imagePath,
        tool: "flat",
      });
      expect(added.isError).toBe(false);
    }
    await agent.call("ready_round", {
      session: SESSION,
      summary: "A hundred flat colours, as wide as a round goes.",
    });

    await page.goto(opened.data.url);
    await expect(page.getByRole("button", { name: /^Open V-/ })).toHaveCount(VARIANT_COUNT);
    await expect(tile(page, 1)).toHaveAttribute("data-selected", "true");

    await test.step("moving and flagging show within 100 ms on a hundred variants", async () => {
      expect(await pressAndTime(page, "ArrowRight", '[data-variant-number="2"][data-selected]')).toBeLessThan(
        RESPONSE_LIMIT_MS,
      );
      expect(await pressAndTime(page, "p", '[data-variant-number="2"][data-flag="pick"]')).toBeLessThan(
        RESPONSE_LIMIT_MS,
      );
    });

    await test.step("the keyboard alone picks and rejects, and a flag does not move the current design", async () => {
      await expect(tile(page, 2)).toHaveAttribute("data-selected", "true");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("p");
      await expect(tile(page, 5)).toHaveAttribute("data-flag", "pick");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("x");
      await expect(tile(page, 7)).toHaveAttribute("data-flag", "reject");
      await expect(tile(page, 7)).toHaveAttribute("data-selected", "true");
      // Down moves one row of the grid, however many columns the window gives it.
      const columnCount = await page.evaluate(() => {
        const tiles = [...document.querySelectorAll<HTMLElement>("[data-variant-number]")];
        return tiles.filter((element) => element.offsetTop === tiles[0]?.offsetTop).length;
      });
      await page.keyboard.press("ArrowDown");
      await expect(tile(page, 7 + columnCount)).toHaveAttribute("data-selected", "true");
      await expect(page.getByRole("button", { name: "PICKED · 2" })).toBeVisible();
      await expect(page.getByRole("button", { name: "REJECTED · 1" })).toBeVisible();
      await expect(page.getByRole("button", { name: `UNFLAGGED · ${VARIANT_COUNT - 3}` })).toBeVisible();
    });

    await test.step("filter to the picks, inspect one, mark a detail on it and reject it there", async () => {
      await page.getByRole("button", { name: "PICKED · 2" }).click();
      await expect(page.getByRole("button", { name: /^Open V-/ })).toHaveCount(2);
      // The arrow takes focus from the filter to a tile, so Enter opens that design.
      await page.keyboard.press("ArrowLeft");
      await expect(tile(page, 2)).toHaveAttribute("data-selected", "true");
      await page.keyboard.press("Enter");
      await expect(page.getByRole("button", { name: "Pick" })).toHaveAttribute("aria-pressed", "true");
      await markRegionAndRate(page, { category: "Typography", stars: 5, from: [0.1, 0.1], to: [0.6, 0.5] });
      await page.keyboard.press("x");
      await expect(page.getByRole("button", { name: "Reject" })).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByRole("status").filter({ hasText: "SAVED" })).toBeVisible();
    });

    await test.step("back on the sheet the filter is as it was, and the rejected design has left it", async () => {
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "PICKED · 1" })).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByRole("button", { name: /^Open V-/ })).toHaveCount(1);
      await expect(tile(page, 5)).toHaveAttribute("data-selected", "true");
    });

    await test.step("a reload shows the same flags", async () => {
      await page.reload();
      await expect(page.getByRole("button", { name: "PICKED · 1" })).toHaveAttribute("aria-pressed", "true");
      await page.getByRole("button", { name: `ALL · ${VARIANT_COUNT}` }).click();
      await expect(tile(page, 2)).toHaveAttribute("data-flag", "reject");
      await expect(tile(page, 5)).toHaveAttribute("data-flag", "pick");
      await expect(tile(page, 7)).toHaveAttribute("data-flag", "reject");
      await expect(page.locator("[data-variant-number][data-flag]")).toHaveCount(3);
    });

    await test.step("the agent receives the flags apart from the region judgment, each with its scope", async () => {
      await page.getByRole("button", { name: "Send to agent" }).click();
      await expect(page.getByText("01 MARKS · 01 JUDGMENTS")).toBeVisible();
      await page.getByRole("button", { name: "Send to agent" }).click();
      await expect(page.getByText(/R1 is with the agent/)).toBeVisible();
      const feedback = await agent.call<{
        flags: { variant_id: string; flag: string }[];
        judgments: { regions: { variant_id: string }[]; judgments: { rating: number }[] };
        unjudged_variants: string[];
      }>("get_feedback", { session: SESSION });
      expect([...feedback.data.flags].sort((a, b) => a.variant_id.localeCompare(b.variant_id))).toEqual([
        { variant_id: "v02", flag: "reject" },
        { variant_id: "v05", flag: "pick" },
        { variant_id: "v07", flag: "reject" },
      ]);
      // The rejected design keeps the 5 on its region: the reject is about the whole, the rating about the part.
      expect(feedback.data.judgments.regions.map((region) => region.variant_id)).toEqual(["v02"]);
      expect(feedback.data.judgments.judgments.map((judgment) => judgment.rating)).toEqual([5]);
      expect(feedback.data.unjudged_variants).toHaveLength(VARIANT_COUNT - 3);
      expect(feedback.data.unjudged_variants).not.toContain("v07");
      expect(feedback.guidance).toContain("reject: do not continue that design as a whole");
    });

    await test.step("the sent round still shows its flags and takes no more", async () => {
      await page.goBack();
      await expect(tile(page, 7)).toHaveAttribute("data-flag", "reject");
      await page.keyboard.press("p");
      await expect(page.locator('[data-variant-number][data-flag="pick"]')).toHaveCount(1);
      await expect(page.getByRole("button", { name: "Pick V-05" })).toBeDisabled();
    });

    expect(pageErrors).toEqual([]);
  } finally {
    await agent.close();
  }
});

// === HELPERS ===

function tile(page: Page, variantNumber: number) {
  return page.locator(`[data-variant-number="${variantNumber}"]`);
}

/** Presses a key inside the page and returns how long the sheet took to show `selector`, in milliseconds. */
function pressAndTime(page: Page, key: string, selector: string): Promise<number> {
  return page.evaluate(
    ({ key, selector }) =>
      new Promise<number>((resolve, reject) => {
        const startedAtMs = performance.now();
        const check = () => {
          if (document.querySelector(selector)) {
            resolve(performance.now() - startedAtMs);
          } else if (performance.now() - startedAtMs > 2000) {
            reject(new Error(`${selector} did not appear after pressing ${key}.`));
          } else {
            requestAnimationFrame(check);
          }
        };
        window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
        check();
      }),
    { key, selector },
  );
}
