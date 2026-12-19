import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { connectAgent, type ScriptedAgent } from "../src/mcp/testing.js";
import { solidPng } from "../src/session/testing.js";

// The round loop, end to end: a scripted agent drives the packaged server through a real MCP client while a
// person works in a real browser.
// brief → round 1 rendered and ready → the person marks, rates and sends → feedback → round 2 → the person sees it.

const SESSION = "e2e-poster";
const CANVAS = { widthPx: 320, heightPx: 200 };

interface Feedback {
  status: string;
  round: number;
  person_note: string | null;
  judgments: {
    locked: boolean;
    regions: { variant_id: string }[];
    judgments: { id: string; rating: number; note: string | null; category: { name: string } | null }[];
  };
}

test("an agent and a person take a session through two rounds", async ({ page }) => {
  const pageErrors = collectPageErrors(page);
  const root = mkdtempSync(join(tmpdir(), "selection-e2e-"));
  const agent = await connectAgent({ root, built: true });
  let reviewUrl = "";

  try {
    await test.step("the agent opens the session from a brief and gets the review URL", async () => {
      const opened = await agent.call<{ url: string; created: boolean }>("open_session", {
        session: SESSION,
        brief: {
          title: "Winter poster",
          direction: "Quiet, technical, confident.",
          required_copy: ["Build context, not prompts."],
          canvas: { width_px: CANVAS.widthPx, height_px: CANVAS.heightPx },
          max_variants: 4,
        },
      });
      expect(opened).toMatchObject({ isError: false, data: { created: true } });
      reviewUrl = opened.data.url;
      expect(reviewUrl).toContain(`?session=${SESSION}`);
    });

    await test.step("the person waits for round 1 while the agent renders it", async () => {
      await page.goto(reviewUrl);
      await expect(page.getByText(/preparing the first round/)).toBeVisible();
      await renderRound(agent, root, { variantCount: 3, respondsTo: [], colour: [40, 60, 200] });
      const ready = await agent.call("ready_round", {
        session: SESSION,
        summary: "Three layouts to find the structure.",
      });
      expect(ready).toMatchObject({ isError: false, data: { url: reviewUrl } });
      await expect(page.getByRole("button", { name: /^Open V-/ })).toHaveCount(3);
      await expect(page.getByText("Three layouts to find the structure.")).toBeVisible();
    });

    await test.step("the agent asks for feedback before the person has sent anything", async () => {
      const pending = await agent.call("get_feedback", { session: SESSION, wait_seconds: 0 });
      expect(pending).toMatchObject({ isError: false, data: { status: "pending", round: 1 } });
    });

    await test.step("mark V-02 with a positive typography judgment", async () => {
      await page.getByRole("button", { name: "Open V-02" }).click();
      await markRegionAndRate(page, {
        category: "Typography",
        stars: 4,
        from: [0.1, 0.1],
        to: [0.6, 0.4],
        // Typed, then the popover closed with Done rather than SAVE NOTE: the note must still be kept.
        unsavedNote: "Kerning feels loose.",
      });
      await expect(page.getByRole("status").filter({ hasText: "SAVED" })).toBeVisible();
    });

    let judgmentIds: string[] = [];
    await test.step("the person sends round 1 with a note while the agent is waiting", async () => {
      const waiting = agent.call<Feedback>("get_feedback", { session: SESSION, wait_seconds: 30 });
      await page.getByRole("button", { name: "Send to agent" }).click();
      await expect(page.getByText("01 MARKS · 01 JUDGMENTS")).toBeVisible();
      await page.getByRole("textbox", { name: /Note on the whole round/ }).fill("Bigger headline.");
      await page.getByRole("button", { name: "Send to agent" }).click();
      await expect(page.getByText(/R1 is with the agent/)).toBeVisible();

      const feedback = await waiting;
      expect(feedback.data).toMatchObject({
        status: "judged",
        round: 1,
        person_note: "Bigger headline.",
        judgments: { locked: true },
        unjudged_variants: ["v01", "v03"],
      });
      expect(feedback.data.judgments.regions.map((region) => region.variant_id)).toEqual(["v02"]);
      expect(feedback.data.judgments.judgments).toEqual([
        expect.objectContaining({
          rating: 4,
          note: "Kerning feels loose.",
          category: expect.objectContaining({ name: "Typography" }),
        }),
      ]);
      expect(feedback.guidance).toContain("responds_to");
      judgmentIds = feedback.data.judgments.judgments.map((judgment) => judgment.id);
    });

    await test.step("round 2, made from that judgment, appears for the person", async () => {
      const variants = await renderRound(agent, root, {
        variantCount: 2,
        respondsTo: judgmentIds,
        colour: [200, 80, 40],
      });
      // Every round-two variant names the judgments it responds to.
      expect(variants.map((variant) => variant.responds_to)).toEqual([judgmentIds, judgmentIds]);
      await agent.call("ready_round", { session: SESSION, summary: "Heavier headline on the split layout." });
      await page.getByRole("link", { name: "Open R2 →" }).click();
      await expect(page.getByRole("button", { name: /^Open V-/ })).toHaveCount(2);
      await expect(page.getByText("Heavier headline on the split layout.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Send to agent" })).toBeVisible();
    });

    await test.step("history lists both rounds and what round 2 acted on", async () => {
      await page.getByRole("link", { name: /HISTORY/ }).click();
      await expect(page.getByText(/JUDGMENTS ACTED ON · 01/)).toBeVisible();
    });

    expect(pageErrors).toEqual([]);
  } finally {
    await agent.close();
  }
});

// === HELPERS ===

/** The agent's side of a round: start it, render solid-colour PNGs somewhere of its own, register each one. */
async function renderRound(
  agent: ScriptedAgent,
  root: string,
  options: { variantCount: number; respondsTo: string[]; colour: [number, number, number] },
): Promise<{ id: string; responds_to: string[] }[]> {
  const started = await agent.call<{ round: number }>("start_round", { session: SESSION });
  expect(started.isError).toBe(false);
  const variants: { id: string; responds_to: string[] }[] = [];
  for (let number = 1; number <= options.variantCount; number += 1) {
    const shade = options.colour.map((channel) => Math.min(255, channel + number * 20)) as [
      number,
      number,
      number,
    ];
    const imagePath = join(root, `render-r${started.data.round}-${number}.png`);
    writeFileSync(imagePath, solidPng(CANVAS.widthPx, CANVAS.heightPx, shade));
    const added = await agent.call<{ variant: { id: string; responds_to: string[] } }>("add_variant", {
      session: SESSION,
      image_path: imagePath,
      tool: "solid colour test renderer",
      settings: { shade },
      seed: number,
      responds_to: options.respondsTo,
    });
    expect(added.isError).toBe(false);
    variants.push(added.data.variant);
  }
  return variants;
}

async function markRegionAndRate(
  page: Page,
  options: {
    category: string;
    stars: number;
    from: [number, number];
    to: [number, number];
    unsavedNote?: string;
  },
): Promise<void> {
  const marking = page.getByRole("button", { name: "◆ Marking" });
  if ((await marking.getAttribute("aria-pressed")) !== "true") {
    await marking.click();
  }
  const artwork = page.getByRole("main").getByRole("img").first();
  const box = await artwork.boundingBox();
  if (!box) {
    throw new Error("The artwork has no bounding box; is it on screen?");
  }
  await page.mouse.move(box.x + box.width * options.from[0], box.y + box.height * options.from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * options.to[0], box.y + box.height * options.to[1], { steps: 8 });
  await page.mouse.up();
  const popover = page.getByRole("dialog");
  const stars = popover.getByRole("group", { name: new RegExp(`^${options.category}`) });
  // The radio is visually hidden; its star label is what a person clicks.
  await stars
    .getByRole("radio", { name: new RegExp(`^${options.stars} of 5`) })
    .locator("..")
    .click();
  await expect(
    popover.getByRole("group", { name: new RegExp(`^${options.category}: ${options.stars} of 5`) }),
  ).toBeVisible();
  if (options.unsavedNote) {
    await popover.getByRole("button", { name: `Add note on ${options.category}` }).click();
    await popover.getByRole("textbox", { name: `Note on ${options.category}` }).fill(options.unsavedNote);
  }
  await popover.getByRole("button", { name: "Done" }).click();
  await expect(popover).toBeHidden();
}

function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  return errors;
}
