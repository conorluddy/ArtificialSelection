import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { devSessionServer } from "./devSessionServer.ts";

// The review page: Vite root is app/, the build lands in dist/app, and the same file configures the `app` Vitest
// project (jsdom). `@ui` is the page's components, `@session` the session core shared with the server.

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react(), devSessionServer()],
  resolve: {
    alias: {
      "@ui": resolve(import.meta.dirname, "ui"),
      "@session": resolve(import.meta.dirname, "../src/session"),
    },
  },
  server: { port: 5173 },
  build: { outDir: resolve(import.meta.dirname, "../dist/app"), emptyOutDir: true },
  test: {
    name: "app",
    include: ["src/**/*.test.{ts,tsx}", "ui/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    setupFiles: ["vitest.setup.ts"],
    css: { modules: { classNameStrategy: "non-scoped" } },
  },
});
