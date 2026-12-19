import { existsSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, sep } from "node:path";
import { API_PREFIX, PRODUCT_ID } from "../product.js";
import { fail, ok, type Result } from "../session/result.js";
import type { StudioContext } from "../session/sessionOperations.js";
import { handleSessionRequest } from "./sessionApi.js";

// The review page's server: the built app and the session endpoints, on loopback only. It prefers one port and
// takes a free one when that is busy, because each agent session starts its own server and two can run at once.

// === TYPES ===

export interface HttpServerOptions {
  /** The built review page (a folder with index.html). */
  appDirectory: string;
  context: StudioContext;
  /** What /info reports as the sessions root; null when the server has no usable one. Defaults to the context's. */
  reportedRoot?: string | null;
  /** Tried first; a free port is used when it is taken. 0 asks for any free port. */
  preferredPort: number;
}

export interface RunningHttpServer {
  port: number;
  /** http://127.0.0.1:<port> */
  origin: string;
  close: () => Promise<void>;
}

const HOST = "127.0.0.1";
const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

// === PUBLIC API ===

/** Starts listening and resolves with the real port. */
export async function startHttpServer(options: HttpServerOptions): Promise<Result<RunningHttpServer>> {
  let port = 0;
  const server = createServer((request, response) => {
    try {
      handleRequest(options, () => port, request, response);
    } catch (error) {
      // A session folder in a state nothing anticipated must not take the agent's MCP connection down with it.
      answerUnexpectedError(response, error);
    }
  });
  try {
    port = await listen(server, options.preferredPort);
  } catch (error) {
    return fail(
      "STUDIO_SERVE_FAILED",
      `Could not start the review page server on ${HOST}: ${error instanceof Error ? error.message : error}`,
      true,
    );
  }
  const close = () =>
    new Promise<void>((done) => {
      server.closeAllConnections();
      server.close(() => done());
    });
  return ok({ port, origin: `http://${HOST}:${port}`, close });
}

/** The page address for one session; it moves on to the session's latest round. */
export function sessionUrl(origin: string, session: string): string {
  return `${origin}/?session=${encodeURIComponent(session)}`;
}

// === PRIVATE HELPERS ===

/** Listens on the preferred port, or on any free one when it is in use. */
async function listen(server: Server, preferredPort: number): Promise<number> {
  try {
    return await listenOn(server, preferredPort);
  } catch (error) {
    if (preferredPort !== 0 && isAddressInUse(error)) {
      return listenOn(server, 0);
    }
    throw error;
  }
}

function answerUnexpectedError(response: ServerResponse, error: unknown): void {
  const message = `The review page server hit an unexpected error: ${error instanceof Error ? error.message : error}. Reload the page; if it persists, check the session folder's files.`;
  if (!response.headersSent) {
    response.writeHead(500, { "content-type": "application/json", "cache-control": "no-store" });
  }
  response.end(JSON.stringify({ error: { code: "STUDIO_SERVER_ERROR", message, retryable: true } }));
}

function listenOn(server: Server, port: number): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const onError = (error: Error) => reject(error);
    server.once("error", onError);
    server.listen(port, HOST, () => {
      server.off("error", onError);
      resolvePort((server.address() as AddressInfo).port);
    });
  });
}

function isAddressInUse(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "EADDRINUSE";
}

function handleRequest(
  options: HttpServerOptions,
  currentPort: () => number,
  request: IncomingMessage,
  response: ServerResponse,
) {
  const send = (status: number, body: string | Buffer, type = "text/plain; charset=utf-8") => {
    response.writeHead(status, { "content-type": type, "cache-control": "no-store" });
    response.end(body);
  };
  // A page on another site cannot read this server by rebinding its hostname to loopback.
  const port = currentPort();
  if (!new Set([`${HOST}:${port}`, `localhost:${port}`]).has(request.headers.host ?? "")) {
    return send(403, "Forbidden host");
  }
  let path: string;
  try {
    path = decodeURIComponent((request.url ?? "/").split("?")[0] ?? "/");
  } catch {
    return send(400, "Bad path");
  }
  if (path === `${API_PREFIX}/info`) {
    const root = options.reportedRoot === undefined ? options.context.rootDirectory : options.reportedRoot;
    return send(200, JSON.stringify({ app: PRODUCT_ID, root }), MIME_TYPES[".json"]);
  }
  if (path.startsWith(`${API_PREFIX}/`) || path === API_PREFIX) {
    if (handleSessionRequest(options.context, request, response, path)) {
      return;
    }
    const unknown = { error: { code: "NOT_FOUND", message: "Unknown path.", retryable: false } };
    return send(404, JSON.stringify(unknown), MIME_TYPES[".json"]);
  }
  serveApp(options.appDirectory, path, send);
}

function serveApp(
  appDirectory: string,
  path: string,
  send: (status: number, body: string | Buffer, type?: string) => void,
) {
  const requested = normalize(join(appDirectory, path));
  const isInside = requested === appDirectory || requested.startsWith(appDirectory + sep);
  // Unknown paths without an extension are the page's own routes (/w/...), which it resolves itself.
  const indexFile = join(appDirectory, "index.html");
  const file =
    isInside && existsSync(requested) && extname(requested) ? requested : extname(path) ? null : indexFile;
  if (!file || !existsSync(file)) {
    return send(404, "Not found");
  }
  send(200, readFileSync(file), MIME_TYPES[extname(file)] ?? "application/octet-stream");
}
