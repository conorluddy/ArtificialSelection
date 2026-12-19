import { defineConfig } from "vitest/config";

// Two projects: the server side runs in Node; the review page (app/vite.config.ts) runs in jsdom.
export default defineConfig({
  test: {
    projects: [
      {
        test: { name: "server", include: ["src/**/*.test.ts", "scripts/**/*.test.ts"], environment: "node" },
      },
      "app/vite.config.ts",
    ],
  },
});
