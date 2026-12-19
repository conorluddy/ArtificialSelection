import { defineConfig } from "vitest/config";

// The server side runs in Node. The review page joins as a second project when it lands.
export default defineConfig({
  test: {
    projects: [
      {
        test: { name: "server", include: ["src/**/*.test.ts", "scripts/**/*.test.ts"], environment: "node" },
      },
    ],
  },
});
