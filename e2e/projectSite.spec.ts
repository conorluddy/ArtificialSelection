import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, resolve, sep } from "node:path";
import { expect, test } from "@playwright/test";
import { solidPng } from "../src/session/testing.js";
import { collectPageErrors, markRegionAndRate } from "./person.js";

// The project site: the review page built with no server behind it, over the session committed in
// site/sessions/. Served here the way GitHub Pages serves it: under /artificialselection/, files only, and
// 404.html for any address that is not a file.

const SITE_DIRECTORY = resolve(import.meta.dirname, "../site/dist");
const BASE = "/artificialselection";
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
};

let server: Server;
let origin = "";

test.beforeAll(async () => {
  if (!existsSync(join(SITE_DIRECTORY, "index.html"))) {
    throw new Error("site/dist is not built; run pnpm build:pages (pnpm e2e does).");
  }
  server = createServer((request, response) => {
    const file = siteFileFor(request.url ?? "/");
    const served = file ?? join(SITE_DIRECTORY, "404.html");
    response.writeHead(file ? 200 : 404, {
      "content-type": TYPES[extname(served)] ?? "application/octet-stream",
    });
    response.end(readFileSync(served));
  });
  await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

/** The file an address names under the base path, or undefined when there is none (GitHub Pages then sends 404.html). */
function siteFileFor(url: string): string | undefined {
  const path = decodeURIComponent(url.split("?")[0] ?? "/");
  if (!path.startsWith(`${BASE}/`)) {
    return undefined;
  }
  const relative = path.slice(BASE.length);
  const requested = normalize(join(SITE_DIRECTORY, relative === "/" ? "index.html" : relative));
  const isFile =
    requested.startsWith(SITE_DIRECTORY + sep) && existsSync(requested) && statSync(requested).isFile();
  return isFile ? requested : undefined;
}

test.afterAll(() => new Promise<void>((closed) => server.close(() => closed())));

test("a visitor lands in the committed round and can judge and send it, all in the tab", async ({ page }) => {
  const pageErrors = collectPageErrors(page);

  await test.step("the front door opens the round's contact sheet", async () => {
    await page.goto(`${origin}${BASE}/`);
    await expect(page).toHaveURL(new RegExp(`${BASE}/w/launch-poster/r/01$`));
    await expect(page.getByRole("button", { name: /^Open V-/ })).toHaveCount(5);
    await expect(page.getByText("LIVE DEMO")).toBeVisible();
    await expect(page.getByText(/five unrelated directions/)).toBeVisible();
  });

  await test.step("every variant image loads", async () => {
    const broken = await page.evaluate(() =>
      [...document.images]
        .filter((image) => !image.complete || image.naturalWidth === 0)
        .map((image) => image.src),
    );
    expect(broken).toEqual([]);
  });

  await test.step("the brief is a link away, with no server", async () => {
    await page.getByRole("link", { name: "Brief and references, 0 references" }).click();
    await expect(page.getByRole("region", { name: "Brief" }).getByText("DIRECTION")).toBeVisible();
    await expect(page.getByText(/This session has no references/)).toBeVisible();
  });

  await test.step("a reference added with no server stays in the tab, and is gone after a reload", async () => {
    await expect(page.getByText("In this demo, changes stay in this tab.")).toBeVisible();
    await page.getByLabel("Image file for a new reference").setInputFiles({
      name: "swatch.png",
      mimeType: "image/png",
      buffer: solidPng(60, 40, [220, 90, 30]),
    });
    await page.getByRole("form", { name: "New reference" }).getByLabel("Your note").fill("This orange.");
    await page.getByRole("button", { name: "ADD REFERENCE" }).click();
    const guides = page.getByRole("region", { name: "guide references" });
    await expect(guides.getByText("This orange.")).toBeVisible();
    const isShown = await guides
      .getByRole("img")
      .evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth === 60);
    expect(isShown).toBe(true);
    await page.getByRole("button", { name: "Retire swatch" }).click();
    await expect(page.getByRole("region", { name: "retired references" })).toBeVisible();

    await page.goBack();
    await expect(page.getByRole("link", { name: "Brief and references, 0 references" })).toBeVisible();
    await page.goForward();
    await page.reload();
    await expect(page.getByText(/This session has no references/)).toBeVisible();
    await page.goBack();
  });

  await test.step("marking and rating a region works with no server", async () => {
    await page.getByRole("button", { name: "Open V-04" }).click();
    await markRegionAndRate(page, { category: "Colour", stars: 5, from: [0.2, 0.2], to: [0.7, 0.6] });
    await expect(page.getByRole("status").filter({ hasText: "SAVED" })).toBeVisible();
  });

  await test.step("a deep link survives a reload, which starts the tab's session again", async () => {
    const address = page.url();
    expect(address).toContain(`${BASE}/w/launch-poster/r/01/v/`);
    await page.reload();
    await expect(page).toHaveURL(address);
    await expect(page.getByRole("button", { name: "Hide overlays" })).toBeVisible();
  });

  await test.step("the round can be sent, and stays sent while the tab is open", async () => {
    await page.getByRole("button", { name: "Send to agent" }).click();
    await page.getByRole("button", { name: "Send to agent" }).click();
    await expect(page.getByText(/R1 is with the agent/)).toBeVisible();
  });

  await test.step("a category can be reworded with no server, and the change stays in the tab", async () => {
    const guidance = "Warmer than the references.";
    const activeCategories = page.getByRole("list", { name: "Active categories" });
    await page.goto(`${origin}${BASE}/w/launch-poster/settings/categories`);
    await expect(page.getByText("In this demo, changes stay in this tab.")).toBeVisible();
    await page.getByRole("button", { name: "Edit Tone" }).click();
    await page.getByRole("textbox", { name: "What to look for" }).fill(guidance);
    await page.getByRole("button", { name: /^Save/ }).click();
    await expect(activeCategories.getByText(guidance)).toBeVisible();
    await page.reload();
    await expect(activeCategories.getByText(/overall mood/)).toBeVisible();
    await expect(activeCategories.getByText(guidance)).toHaveCount(0);
  });

  // The 404 that carries a deep link is how GitHub Pages serves it; the browser reports it as a failed load.
  expect(pageErrors.filter((message) => !message.includes("404"))).toEqual([]);
});
