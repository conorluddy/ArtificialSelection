import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { connectAgent, type ScriptedAgent } from "../src/mcp/testing.js";
import { solidPng } from "../src/session/testing.js";
import { collectPageErrors, markRegionAndNote, markRegionAndRate } from "./person.js";

// The round loop, end to end: a scripted agent drives the packaged server through a real MCP client while a
// person works in a real browser.
// brief → round 1 rendered and ready → the person marks, rates, notes and sends it as Refine → feedback → the
// person rewords a category → round 2, which the agent starts with that wording and that direction → the person
// sees it, with no direction chosen for the round after.

const SESSION = "e2e-poster";
const CANVAS = { widthPx: 320, heightPx: 200 };
const EDITED_GUIDANCE = "Colder and quieter than round 1.";
const UNRATED_NOTE = "Too cold in this corner.";
const PAGE_REFERENCE_NOTE = "The type from this, not the colour.";
const PERSON_LOGO_NOTE = "Keep it exactly as drawn, top left.";
/** What the person attaches to that note: "more like this". */
const REFERENCE_IMAGE = solidPng(24, 16, [214, 120, 40]);

interface Feedback {
  status: string;
  round: number;
  person_note: string | null;
  next_direction: string | null;
  judgments: {
    locked: boolean;
    regions: { id: string; variant_id: string; rect: Rect }[];
    judgments: {
      id: string;
      rating: number;
      note: string | null;
      category: { name: string } | null;
      attachments?: { file: string; path: string; width_px: number; height_px: number }[];
    }[];
  };
  crops: {
    region_id: string;
    variant_id: string;
    path: string;
    width_px: number;
    height_px: number;
    shows: Rect;
  }[];
  crops_missing: unknown[];
  references_changed: { id: string; change: string; note: string | null; path: string }[];
}

interface Rect {
  x_px: number;
  y_px: number;
  width_px: number;
  height_px: number;
}

test("an agent and a person take a session through two rounds", async ({ page, browser }) => {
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

    await test.step("the agent adds the file the person gave it, with their words", async () => {
      const logoPath = join(root, "logo.png");
      writeFileSync(logoPath, solidPng(320, 200, [30, 60, 160]));
      const added = await agent.call("add_reference", {
        session: SESSION,
        file: logoPath,
        role: "fixed",
        note: "Our mark. Do not redraw it.",
      });
      expect(added).toMatchObject({ isError: false, data: { created: true } });
    });

    await test.step("the person waits for round 1 while the agent renders it", async () => {
      await page.goto(reviewUrl);
      await expect(page.getByText(/preparing the first round/)).toBeVisible();
      await renderRound(agent, root, { variantCount: 3, respondsTo: [] });
      const ready = await agent.call("ready_round", {
        session: SESSION,
        summary: "Three layouts to find the structure.",
      });
      expect(ready).toMatchObject({ isError: false, data: { url: reviewUrl } });
      // The page is told of changes as they happen: no reload, and inside two seconds.
      await expect(page.getByRole("button", { name: /^Open V-/ })).toHaveCount(3, { timeout: 2000 });
      await expect(page.getByText("Three layouts to find the structure.")).toBeVisible({ timeout: 2000 });
    });

    await test.step("the agent asks for feedback before the person has sent anything", async () => {
      const pending = await agent.call("get_feedback", { session: SESSION, wait_seconds: 0 });
      expect(pending).toMatchObject({ isError: false, data: { status: "pending", round: 1 } });
    });

    await test.step("with round 1 on screen, the person opens the brief and the reference in full", async () => {
      await page.getByRole("link", { name: "Brief and references, 1 reference" }).click();
      await expect(
        page.getByRole("region", { name: "Brief" }).getByText("Quiet, technical, confident."),
      ).toBeVisible();
      const fixed = page.getByRole("region", { name: "fixed references" });
      await expect(fixed.getByText("Our mark. Do not redraw it.")).toBeVisible();
      await expect(fixed.getByText("THE AGENT HAS HAD IT SINCE R1")).toBeVisible();

      // By keyboard: open it, and Escape brings the list back with focus where it was.
      const open = fixed.getByRole("button", { name: "Open logo at full size" });
      await open.focus();
      await page.keyboard.press("Enter");
      const viewer = page.getByRole("dialog", { name: "logo at full size" });
      await viewer.getByRole("button", { name: "100%" }).click();
      const shown = await viewer.getByRole("img").evaluate((image: HTMLImageElement) => ({
        widthPx: image.clientWidth,
        naturalWidthPx: image.naturalWidth,
      }));
      expect(shown).toEqual({ widthPx: 320, naturalWidthPx: 320 });
      await page.keyboard.press("Escape");
      await expect(viewer).toBeHidden();
      await expect(open).toBeFocused();
      await page.goBack();
    });

    await test.step("the strip on the contact sheet leads to that reference", async () => {
      await page.getByRole("list", { name: "References" }).getByRole("link").click();
      await expect(page).toHaveURL(/\/w\/[^/]+\/references\/logo$/);
      await expect(page.getByRole("button", { name: "Open logo at full size" })).toBeVisible();
      await page.goBack();
    });

    await test.step("the person adds a reference on the page and rewrites the note on the logo", async () => {
      await page.getByRole("link", { name: "Brief and references, 1 reference" }).click();
      await page.getByLabel("Image file for a new reference").setInputFiles({
        name: "Type sample.png",
        mimeType: "image/png",
        buffer: solidPng(120, 80, [200, 180, 40]),
      });
      const form = page.getByRole("form", { name: "New reference" });
      await form.getByLabel("Your note").fill(PAGE_REFERENCE_NOTE);
      await form.getByRole("button", { name: "ADD REFERENCE" }).click();
      const guides = page.getByRole("region", { name: "guide references" });
      await expect(guides.getByText(PAGE_REFERENCE_NOTE)).toBeVisible();

      // It is in the session folder, not only on the page.
      await page.reload();
      await expect(guides.getByText(/ADDED ON THIS PAGE/)).toBeVisible();
      await expect(guides.getByText("NO ROUND HAS BEEN STARTED SINCE IT WAS ADDED")).toBeVisible();
      await expect(page.getByRole("heading", { name: "References · 2" })).toBeVisible();

      await page.getByRole("button", { name: "Edit logo" }).click();
      const edit = page.getByRole("form", { name: "Edit logo" });
      await edit.getByLabel("Your note").fill(PERSON_LOGO_NOTE);
      await edit.getByRole("button", { name: "SAVE" }).click();
      await expect(
        page.getByRole("region", { name: "fixed references" }).getByText(PERSON_LOGO_NOTE),
      ).toBeVisible();
      await page.goBack();
      await expect(page.getByRole("link", { name: "Brief and references, 2 references" })).toBeVisible();
    });

    await test.step("the agent's own wording for the logo does not replace the person's", async () => {
      const again = await agent.call<{ changed: boolean; kept: string[]; reference: { note: string } }>(
        "add_reference",
        { session: SESSION, file: join(root, "logo.png"), note: "The agent's paraphrase." },
      );
      expect(again.data).toMatchObject({ changed: false, reference: { note: PERSON_LOGO_NOTE } });
      expect(again.data.kept).toHaveLength(1);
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

    await test.step("mark another part of V-02 with a note and no rating", async () => {
      await markRegionAndNote(page, {
        category: "Colour",
        note: UNRATED_NOTE,
        from: [0.65, 0.55],
        to: [0.95, 0.9],
        image: { name: "warmer.png", mimeType: "image/png", buffer: REFERENCE_IMAGE },
      });
      await expect(page.getByRole("status").filter({ hasText: "SAVED" })).toBeVisible();
    });

    let judgmentIds: string[] = [];
    await test.step("the person sends round 1 as Refine with a note while the agent is waiting", async () => {
      const waiting = agent.call<Feedback>("get_feedback", { session: SESSION, wait_seconds: 30 });
      await page.getByRole("button", { name: "Send to agent" }).click();
      await expect(page.getByText("02 MARKS · 02 JUDGMENTS")).toBeVisible();
      await expect(page.getByText(/None chosen/)).toBeVisible();
      await page.getByRole("textbox", { name: /Note on the whole round/ }).fill("Bigger headline.");
      await page.getByRole("button", { name: "Refine", exact: true }).click();
      await expect(page.getByRole("button", { name: "Refine", exact: true })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      // Choosing a direction leaves the note as typed.
      await expect(page.getByRole("textbox", { name: /Note on the whole round/ })).toHaveValue(
        "Bigger headline.",
      );
      await page.getByRole("button", { name: "Send to agent" }).click();
      await expect(page.getByText(/R1 is with the agent/)).toBeVisible();

      const feedback = await waiting;
      expect(feedback.data).toMatchObject({
        status: "judged",
        round: 1,
        person_note: "Bigger headline.",
        next_direction: "refine",
        judgments: { locked: true },
        unjudged_variants: ["v01", "v03"],
      });
      // What the person did to the references while round 1 was open.
      expect(feedback.data.references_changed.map(({ id, change, note }) => ({ id, change, note }))).toEqual([
        { id: "logo", change: "changed", note: PERSON_LOGO_NOTE },
        { id: "type-sample", change: "added", note: PAGE_REFERENCE_NOTE },
      ]);
      expect(existsSync(feedback.data.references_changed[1]?.path ?? "")).toBe(true);
      expect(feedback.data.judgments.regions.map((region) => region.variant_id)).toEqual(["v02", "v02"]);
      expect(feedback.data.judgments.judgments).toEqual([
        expect.objectContaining({
          rating: 4,
          note: "Kerning feels loose.",
          category: expect.objectContaining({ name: "Typography" }),
        }),
        expect.objectContaining({
          rating: 0,
          note: UNRATED_NOTE,
          category: expect.objectContaining({ name: "Colour" }),
        }),
      ]);
      await test.step("the agent is handed the image the person attached to the unrated note", () => {
        const [rated, noted] = feedback.data.judgments.judgments;
        expect(rated).not.toHaveProperty("attachments");
        const [attachment, ...others] = noted?.attachments ?? [];
        expect(others).toEqual([]);
        expect(attachment).toMatchObject({ width_px: 24, height_px: 16 });
        expect(attachment?.path).toBe(
          join(root, "selection", SESSION, "rounds/01/attachments", attachment?.file ?? ""),
        );
        expect(readFileSync(attachment?.path ?? "")).toEqual(REFERENCE_IMAGE);
        expect(feedback.guidance).toContain("Open every one before acting on that judgment");
      });
      expect(feedback.guidance).toContain("responds_to");
      // The direction arrives as a value with its instruction, and the unrated note is to be acted on.
      expect(feedback.guidance).toContain("Refine");
      expect(feedback.guidance).toContain("vary one aspect at a time");
      expect(feedback.guidance).toContain("Act on every note, whether or not its judgment carries a rating");
      await test.step("the agent is handed a crop of what the person marked", () => {
        const [region] = feedback.data.judgments.regions;
        const [crop] = feedback.data.crops;
        expect(feedback.data.crops_missing).toEqual([]);
        expect(crop).toMatchObject({ region_id: region?.id, variant_id: "v02" });
        expect(crop?.path).toBe(join(root, "selection", SESSION, "rounds/01/crops/m01-v02.png"));
        // The crop covers the marked rectangle, with some of what is around it.
        const marked = region?.rect ?? { x_px: 0, y_px: 0, width_px: 0, height_px: 0 };
        const shown = crop?.shows ?? marked;
        expect(shown.x_px).toBeLessThanOrEqual(marked.x_px);
        expect(shown.y_px).toBeLessThanOrEqual(marked.y_px);
        expect(shown.width_px).toBeGreaterThan(marked.width_px);
        expect(shown.height_px).toBeGreaterThan(marked.height_px);
        // Its pixels are that area of V-02: the scripted renderer makes every pixel say where it is.
        const [widthPx, heightPx] = [shown.width_px, shown.height_px];
        expect(readPng(crop?.path ?? "", [0, 0], [widthPx - 1, heightPx - 1])).toEqual({
          widthPx,
          heightPx,
          colours: [
            variantColourAt(2, shown.x_px, shown.y_px),
            variantColourAt(2, shown.x_px + widthPx - 1, shown.y_px + heightPx - 1),
          ],
        });
      });
      judgmentIds = feedback.data.judgments.judgments.map((judgment) => judgment.id);
    });

    const categoriesUrl = () => `${new URL(reviewUrl).origin}/w/${SESSION}/settings/categories`;
    const categoriesFile = join(root, "selection", SESSION, "categories.json");
    const editedOrder = ["Typography", "Colour", "Layout", "Imagery", "Tone", "Hierarchy"];
    await test.step("the person rewords a category and moves it up, which writes the list to the folder", async () => {
      await page.getByRole("link", { name: "CATEGORIES" }).click();
      await expect(page).toHaveURL(categoriesUrl());
      await expect(activeCategoryNames(page)).toHaveText([
        "Typography",
        "Colour",
        "Layout",
        "Imagery",
        "Hierarchy",
        "Tone",
      ]);
      // Nothing has changed yet, so the folder still has no category file.
      expect(existsSync(categoriesFile)).toBe(false);
      await page.getByRole("button", { name: "Edit Tone" }).click();
      await page.getByRole("textbox", { name: "What to look for" }).fill(EDITED_GUIDANCE);
      await page.getByRole("button", { name: /^Save/ }).click();
      await expect(activeCategories(page).getByText(EDITED_GUIDANCE)).toBeVisible();
      // The move buttons only show on hover or focus; the handle's keyboard shortcut is always there.
      await page.getByRole("button", { name: "Reorder Tone" }).press("Alt+ArrowUp");
      await expect(activeCategoryNames(page)).toHaveText(editedOrder);
      const stored = JSON.parse(readFileSync(categoriesFile, "utf8")) as {
        schema_version: string;
        categories: { name: string }[];
      };
      expect(stored.schema_version).toBe("1.5.0");
      expect(stored.categories.map((category) => category.name)).toEqual(editedOrder);
    });

    await test.step("another browser, with nothing stored, shows the same list in the same order", async () => {
      const otherBrowser = await browser.newContext();
      const otherPage = await otherBrowser.newPage();
      await otherPage.goto(categoriesUrl());
      await expect(activeCategoryNames(otherPage)).toHaveText(editedOrder);
      await expect(activeCategories(otherPage).getByText(EDITED_GUIDANCE)).toBeVisible();
      await otherBrowser.close();
      await page.goBack();
      await expect(page.getByText(/R1 is with the agent/)).toBeVisible();
    });

    await test.step("round 2 starts with the reworded category, and appears for the person", async () => {
      const { variants, categories, previousDirection, guidance, references } = await renderRound(
        agent,
        root,
        {
          variantCount: 2,
          respondsTo: judgmentIds,
        },
      );
      // Every reference in use, with what the person changed since round 1 was started.
      expect(
        references.map(({ id, role, state, provenance }) => ({ id, role, state, kind: provenance.kind })),
      ).toEqual([
        { id: "logo", role: "fixed", state: "changed", kind: "file" },
        { id: "type-sample", role: "guide", state: "new", kind: "page" },
      ]);
      expect(guidance).toContain("Open every reference that is new or changed");
      expect(previousDirection).toBe("refine");
      expect(guidance).toContain("vary one aspect at a time");
      expect(categories.map((category) => category.name)).toEqual(editedOrder);
      expect(categories.find((category) => category.name === "Tone")?.guidance).toBe(EDITED_GUIDANCE);
      // Every round-two variant names the judgments it responds to.
      expect(variants.map((variant) => variant.responds_to)).toEqual([judgmentIds, judgmentIds]);
      await agent.call("ready_round", { session: SESSION, summary: "Heavier headline on the split layout." });
      await expect(page.getByRole("link", { name: "Open R2 →" })).toBeVisible({ timeout: 2000 });
      await page.getByRole("link", { name: "Open R2 →" }).click();
      await expect(page.getByRole("button", { name: /^Open V-/ })).toHaveCount(2);
      await expect(page.getByText("Heavier headline on the split layout.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Send to agent" })).toBeVisible();
    });

    await test.step("round 2's send screen starts with no direction chosen", async () => {
      await page.getByRole("button", { name: "Send to agent" }).click();
      await expect(page.getByText(/None chosen/)).toBeVisible();
      for (const label of ["Wild", "Explore", "Refine", "Polish"]) {
        await expect(page.getByRole("button", { name: label, exact: true })).toHaveAttribute(
          "aria-pressed",
          "false",
        );
      }
      await page.goBack();
    });

    await test.step("the person makes R2 V-02 a reference from its inspect screen", async () => {
      await page.getByRole("button", { name: "Open V-02" }).click();
      await page.getByRole("button", { name: "Use R2 V-02 as reference" }).click();
      const dialog = page.getByRole("dialog", { name: "Use R2 V-02 as reference" });
      // Letters that are shortcuts on the screen behind (P picks, X rejects) are only text here.
      await dialog.getByLabel("Your note").fill("px: this layout, for the label rounds");
      await dialog.getByRole("button", { name: "GUIDE" }).focus();
      await page.keyboard.press("p");
      await dialog.getByRole("button", { name: "ADD REFERENCE" }).click();
      await expect(dialog.getByText(/R2 V-02 is now a reference/)).toBeVisible();

      await dialog.getByRole("link", { name: /OPEN IT IN REFERENCES/ }).click();
      const guides = page.getByRole("region", { name: "guide references" });
      await expect(guides.getByRole("link", { name: "R2 V-02" })).toBeVisible();
      await expect(guides.getByText("px: this layout, for the label rounds")).toBeVisible();
      const session = join(root, "selection", SESSION);
      expect(readFileSync(join(session, "references/r02-v02.png"))).toEqual(
        readFileSync(join(session, "rounds/02/variants/v02.png")),
      );

      // The link on the reference leads back to the variant, which the stray P did not pick.
      await guides.getByRole("link", { name: "R2 V-02" }).click();
      await expect(page.getByRole("button", { name: "Use R2 V-02 as reference" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Pick", exact: true })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      await page.getByRole("link", { name: "Round 2" }).click();
      await expect(page.getByRole("button", { name: /^Open V-/ })).toHaveCount(2);
    });

    await test.step("history lists both rounds and what round 2 acted on", async () => {
      await page.getByRole("link", { name: /HISTORY/ }).click();
      await expect(page.getByText(/JUDGMENTS ACTED ON · 02/)).toBeVisible();
    });

    expect(pageErrors).toEqual([]);
  } finally {
    await agent.close();
  }
});

// === HELPERS ===

/** The agent's side of a round: start it, render PNGs somewhere of its own, register each one. */
async function renderRound(
  agent: ScriptedAgent,
  root: string,
  options: { variantCount: number; respondsTo: string[] },
): Promise<{
  variants: { id: string; responds_to: string[] }[];
  categories: { id: string; name: string; guidance: string }[];
  previousDirection: string | null;
  guidance: string;
  references: { id: string; role: string; state: string; provenance: { kind: string } }[];
}> {
  const started = await agent.call<{
    round: number;
    categories: { id: string; name: string; guidance: string }[];
    previous_direction: string | null;
    references: { id: string; role: string; state: string; provenance: { kind: string } }[];
  }>("start_round", { session: SESSION });
  expect(started.isError).toBe(false);
  const variants: { id: string; responds_to: string[] }[] = [];
  for (let number = 1; number <= options.variantCount; number += 1) {
    const imagePath = join(root, `render-r${started.data.round}-${number}.png`);
    writeFileSync(imagePath, variantPng(number));
    const added = await agent.call<{ variant: { id: string; responds_to: string[] } }>("add_variant", {
      session: SESSION,
      image_path: imagePath,
      tool: "position pattern test renderer",
      settings: { pattern: "position" },
      seed: number,
      responds_to: options.respondsTo,
    });
    expect(added.isError).toBe(false);
    variants.push(added.data.variant);
  }
  return {
    variants,
    categories: started.data.categories,
    previousDirection: started.data.previous_direction,
    guidance: started.guidance ?? "",
    references: started.data.references,
  };
}

type Photon = typeof import("@silvia-odwyer/photon-node");
/** The library the server crops with, used here to make the variants and to read the crops back. */
const photon = createRequire(import.meta.url)("@silvia-odwyer/photon-node") as Photon;

/** What the scripted renderer paints at a position: red and green give the place, blue the variant. */
function variantColourAt(number: number, xPx: number, yPx: number): [number, number, number] {
  return [xPx % 256, yPx % 256, ((xPx >> 8) << 4) | number];
}

function variantPng(number: number): Uint8Array {
  const pixels = new Uint8Array(CANVAS.widthPx * CANVAS.heightPx * 4);
  for (let y = 0; y < CANVAS.heightPx; y += 1) {
    for (let x = 0; x < CANVAS.widthPx; x += 1) {
      pixels.set([...variantColourAt(number, x, y), 255], (y * CANVAS.widthPx + x) * 4);
    }
  }
  const image = new photon.PhotonImage(pixels, CANVAS.widthPx, CANVAS.heightPx);
  try {
    return image.get_bytes();
  } finally {
    image.free();
  }
}

/** A PNG's size and the colours of the pixels asked for. */
function readPng(
  path: string,
  ...at: [number, number][]
): { widthPx: number; heightPx: number; colours: number[][] } {
  const image = photon.PhotonImage.new_from_byteslice(readFileSync(path));
  try {
    const widthPx = image.get_width();
    const pixels = image.get_raw_pixels();
    return {
      widthPx,
      heightPx: image.get_height(),
      colours: at.map(([x, y]) => [...pixels.subarray((y * widthPx + x) * 4, (y * widthPx + x) * 4 + 3)]),
    };
  } finally {
    image.free();
  }
}

/** The names in the category settings list, top to bottom. */
function activeCategoryNames(page: Page) {
  return activeCategories(page).locator("li > span:nth-of-type(2)");
}

function activeCategories(page: Page) {
  return page.getByRole("list", { name: "Active categories" });
}
