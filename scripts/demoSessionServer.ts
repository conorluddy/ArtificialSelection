import { cpSync, mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { API_PREFIX, PRODUCT_ID } from "../src/product.js";
import { handleSessionRequest } from "../src/server/sessionApi.js";

// The session endpoints the MCP server serves, over a temporary sessions root holding a copy of the demo fixture
// as session "demo". Started by the Vite dev server (app/devSessionServer.ts); prints its port, then serves.
// Writes land in the copy, never in the fixture.

const DEMO_SESSION_ID = "demo";
const repositoryRoot = resolve(import.meta.dirname, "..");
const rootDirectory = mkdtempSync(join(tmpdir(), "artificialselection-dev-"));
cpSync(join(repositoryRoot, "fixtures/demo-session"), join(rootDirectory, "selection", DEMO_SESSION_ID), {
  recursive: true,
});

const server = createServer((request, response) => {
  const path = decodeURIComponent((request.url ?? "/").split("?")[0] ?? "/");
  if (path === `${API_PREFIX}/info`) {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ app: PRODUCT_ID, root: rootDirectory }));
    return;
  }
  if (!handleSessionRequest({ rootDirectory, now: () => new Date() }, request, response, path)) {
    response.writeHead(404, { "content-type": "application/json" });
    response.end(
      JSON.stringify({ error: { code: "NOT_FOUND", message: "Unknown path.", retryable: false } }),
    );
  }
});
server.listen(0, "127.0.0.1", () => {
  const { port } = server.address() as AddressInfo;
  process.stdout.write(`${JSON.stringify({ port, rootDirectory })}\n`);
});
