#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createMcpServer } from "./mcp/createMcpServer.js";
import { PRODUCT_ID } from "./product.js";
import { readServerSettings } from "./root.js";
import { startHttpServer } from "./server/httpServer.js";
import type { Result } from "./session/result.js";
import type { StudioContext } from "./session/sessionOperations.js";

// The one process: speaks MCP to the agent over stdio and serves the review page to the person's browser on
// 127.0.0.1. stdout belongs to the MCP transport, so everything said here goes to stderr.

const log = (event: string, fields: Record<string, unknown> = {}) =>
  process.stderr.write(`${JSON.stringify({ app: PRODUCT_ID, event, ...fields })}\n`);

const settings = readServerSettings(process.argv.slice(2), process.env, process.cwd());
const context: Result<StudioContext> = settings.root.ok
  ? { ok: true, value: { rootDirectory: settings.root.value, now: () => new Date() } }
  : settings.root;
if (!context.ok) {
  log("root_unusable", { message: context.error.message });
}

// Built: dist/bin.js beside dist/app. From source (tsx src/bin.ts): the build output one level up.
const appDirectory =
  [join(import.meta.dirname, "app"), join(import.meta.dirname, "../dist/app")].find((directory) =>
    existsSync(join(directory, "index.html")),
  ) ?? join(import.meta.dirname, "app");

const http = await startHttpServer({
  appDirectory,
  // With no usable root the page still loads and lists nothing; the tools say what to fix.
  context: context.ok ? context.value : { rootDirectory: import.meta.dirname, now: () => new Date() },
  reportedRoot: context.ok ? context.value.rootDirectory : null,
  preferredPort: settings.preferredPort,
});
if (!http.ok) {
  log("serve_failed", { message: http.error.message });
  process.exit(1);
}
log("listening", { url: http.value.origin, root: context.ok ? context.value.rootDirectory : null });

const { version } = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")) as {
  version: string;
};
const dependencies = { context, reviewOrigin: http.value.origin };
const stdio = serveStdio(() => createMcpServer(version, dependencies), {
  onerror: (error) => log("mcp_error", { message: error.message }),
});

// Last resort: one bad request or file must not end the agent's session. Say what happened and carry on.
process.on("uncaughtException", (error) => log("uncaught_exception", { message: error.message }));
process.on("unhandledRejection", (reason) => log("unhandled_rejection", { message: String(reason) }));

const shutDown = async () => {
  await Promise.allSettled([stdio.close(), http.value.close()]);
  process.exit(0);
};
process.on("SIGINT", shutDown);
process.on("SIGTERM", shutDown);
// The host closing stdin is how an agent session ends.
process.stdin.on("end", shutDown);
