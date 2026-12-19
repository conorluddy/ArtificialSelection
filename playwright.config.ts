import { defineConfig, devices } from "@playwright/test";

/** `pnpm e2e:watch` opens a visible browser and slows each action so a person can follow along. */
const isWatching = process.env.E2E_WATCH === "1";

// No web server here: the spec's scripted agent starts the packaged server over MCP, exactly as a host would,
// and the browser opens the URL that open_session returns. `pnpm e2e` builds first.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  retries: 0,
  timeout: isWatching ? 600_000 : 120_000,
  reporter: "list",
  use: {
    viewport: { width: 1280, height: 800 },
    acceptDownloads: true,
    ...(isWatching ? { headless: false, launchOptions: { slowMo: 400 } } : {}),
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
});
