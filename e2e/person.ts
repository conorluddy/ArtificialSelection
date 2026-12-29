import { expect, type Page } from "@playwright/test";

// What a person does on the review page, shared by the specs.

export async function markRegionAndRate(
  page: Page,
  options: {
    category: string;
    stars: number;
    from: [number, number];
    to: [number, number];
    unsavedNote?: string;
  },
): Promise<void> {
  const popover = await drawRegion(page, options.from, options.to);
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
    await popover
      .getByRole("textbox", { name: `Note on ${options.category}`, exact: true })
      .fill(options.unsavedNote);
  }
  await popover.getByRole("button", { name: "Done" }).click();
  await expect(popover).toBeHidden();
}

/** Marks a region and writes a note on it without giving it a rating, with a reference image when one is given. */
export async function markRegionAndNote(
  page: Page,
  options: {
    category: string;
    note: string;
    from: [number, number];
    to: [number, number];
    image?: { name: string; mimeType: string; buffer: Buffer };
  },
): Promise<void> {
  const popover = await drawRegion(page, options.from, options.to);
  await popover.getByRole("button", { name: `Add note on ${options.category}` }).click();
  await popover.getByRole("textbox", { name: `Note on ${options.category}`, exact: true }).fill(options.note);
  if (options.image) {
    // Attached while the note is still a draft: closing the popover must keep both.
    await popover.getByLabel(`Image file for note on ${options.category}`).setInputFiles(options.image);
    await expect(
      popover.getByRole("img", { name: `Reference 1 on note on ${options.category}` }),
    ).toBeVisible();
  }
  await popover.getByRole("button", { name: "Done" }).click();
  await expect(popover).toBeHidden();
}

/** Drags a rectangle over the artwork, as fractions of its size, and returns the popover that opens. */
async function drawRegion(page: Page, from: [number, number], to: [number, number]) {
  const artwork = page.getByRole("main").getByRole("img").first();
  const box = await artwork.boundingBox();
  if (!box) {
    throw new Error("The artwork has no bounding box; is it on screen?");
  }
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 8 });
  await page.mouse.up();
  return page.getByRole("dialog");
}

export function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  return errors;
}
