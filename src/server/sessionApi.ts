import { existsSync, type FSWatcher, readFileSync, realpathSync, statSync, watch } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, sep } from "node:path";
import { API_PREFIX, FILE_NAME_HEADER, WRITE_HEADER } from "../product.js";
import { addAttachment } from "../session/attachments.js";
import { putCategories } from "../session/categoryWrites.js";
import {
  ATTACHMENT_FILE_PATTERN,
  ATTACHMENT_REFUSALS,
  MAX_ATTACHMENT_BYTES,
  MAX_REFERENCE_UPLOAD_BYTES,
  REFERENCE_REFUSALS,
  ROUND_DIRECTION_IDS,
  ROUND_DIRECTORY_PATTERN,
  SAFE_FILE_NAME_PATTERN,
  SESSION_ID_PATTERN,
  SESSION_PATHS,
} from "../session/contract.js";
import { describeRound, describeSession, listSessions } from "../session/describeSession.js";
import { judgeRound, putJudgments, type RoundLocation } from "../session/judgmentWrites.js";
import { type RoundRecord, roundDirectionSchema, roundRecordSchema } from "../session/records.js";
import { addPageReference, addVariantReference, editReference } from "../session/references.js";
import type { StudioError } from "../session/result.js";
import { readJson } from "../session/sessionFiles.js";
import { type StudioContext, sessionDirectoryFor } from "../session/sessionOperations.js";

// The session endpoints the review page uses: read the session folder, stream changes, record the person's
// judgments. The agent writes variants through the MCP tools; this side only reads them and writes
// judgments.json, round.json, categories.json, the images attached to notes and the session's references.
//
//   GET  /__selection/sessions                                    every session, newest first
//   GET  /__selection/sessions/:session                           brief, references, rounds, issues
//   PUT  /__selection/sessions/:session/categories                replace the person's category list
//   GET  /__selection/sessions/:session/events                    server-sent `change` events
//   GET  /__selection/sessions/:session/references/:file          a reference image
//   POST /__selection/sessions/:session/references                add an image as a reference; the body is
//                                                                 the image's bytes
//   POST /__selection/sessions/:session/references/from-variant   make a variant of this session a reference
//   PUT  /__selection/sessions/:session/references/:id            the person's note, role and retirement
//   GET  /__selection/sessions/:session/rounds/:NN                round, variants, judgments
//   GET  /__selection/sessions/:session/rounds/:NN/variants/:file a variant image
//   PUT  /__selection/sessions/:session/rounds/:NN/judgments      replace the round's judgments
//   POST /__selection/sessions/:session/rounds/:NN/judge          send the round to the agent, with an
//                                                                 optional person_note and direction
//   POST /__selection/sessions/:session/rounds/:NN/attachments    store an image for a note; the body is
//                                                                 the image's bytes
//   GET  /__selection/sessions/:session/rounds/:NN/attachments/:file  an image attached to a note

// === CONSTANTS ===

const MAX_JSON_BYTES = 5 * 1024 * 1024;
const SSE_DEBOUNCE_MS = 150;
const IMAGE_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};
const SESSIONS_SEGMENT = "sessions";
const CATEGORIES_SEGMENT = "categories";
const FROM_VARIANT_SEGMENT = "from-variant";

// === PUBLIC API ===

/** Handles /__selection/sessions and everything under it. Returns false when the path is not a session path. */
export function handleSessionRequest(
  context: StudioContext,
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
): boolean {
  const segments = path.split("/").filter(Boolean);
  if (`/${segments[0]}` !== API_PREFIX || segments[1] !== SESSIONS_SEGMENT) {
    return false;
  }
  const exchange: Exchange = { context, request, response, method: request.method ?? "GET" };
  const [, , session, ...rest] = segments;
  if (session === undefined) {
    listAllSessions(exchange);
  } else {
    routeSession(exchange, session, rest);
  }
  return true;
}

// === ROUTING ===

interface Exchange {
  context: StudioContext;
  request: IncomingMessage;
  response: ServerResponse;
  method: string;
}

function listAllSessions(exchange: Exchange) {
  if (exchange.method !== "GET") {
    return sendProblem(exchange, 405, "METHOD_NOT_ALLOWED", "Use GET.");
  }
  sendJson(exchange, 200, { sessions: listSessions(exchange.context.rootDirectory) });
}

function routeSession(exchange: Exchange, session: string, rest: string[]) {
  if (!SESSION_ID_PATTERN.test(session)) {
    return sendProblem(exchange, 400, "INVALID_ARGUMENT", "Invalid session name.");
  }
  const directory = sessionDirectoryFor(exchange.context.rootDirectory, session);
  if (!existsSync(join(directory, SESSION_PATHS.brief))) {
    return sendProblem(
      exchange,
      404,
      "STUDIO_BRIEF_MISSING",
      `No session ${session} here. Ask the agent to open it.`,
    );
  }
  const [area, name, ...tail] = rest;
  const isGet = exchange.method === "GET";
  if (area === undefined && isGet) {
    return sendJson(exchange, 200, describeSession(directory));
  }
  if (area === CATEGORIES_SEGMENT && name === undefined) {
    return receiveWrite(exchange, "PUT", (body) => {
      const saved = putCategories(directory, body);
      return saved.ok
        ? sendJson(exchange, 200, { categories: saved.value })
        : sendError(exchange, saved.error);
    });
  }
  if (area === "events" && name === undefined && isGet) {
    return streamEvents(exchange, directory, session);
  }
  if (area === SESSION_PATHS.references && tail.length === 0) {
    return routeReferences(exchange, directory, session, name);
  }
  if (area === SESSION_PATHS.rounds && name !== undefined && ROUND_DIRECTORY_PATTERN.test(name)) {
    return routeRound(exchange, directory, name, tail);
  }
  sendProblem(exchange, 404, "NOT_FOUND", "Unknown session path.");
}

/** GET an image by file name; POST the bytes of a new one, or a variant to copy; PUT what the person set on one, by id. */
function routeReferences(exchange: Exchange, directory: string, session: string, name: string | undefined) {
  if (name === undefined) {
    return receiveBody(
      exchange,
      "POST",
      MAX_REFERENCE_UPLOAD_BYTES,
      (bytes) => {
        const added = addPageReference(exchange.context, session, bytes, uploadedFileName(exchange));
        return added.ok ? sendJson(exchange, 200, added.value) : sendError(exchange, added.error);
      },
      REFERENCE_REFUSALS.tooLarge,
    );
  }
  if (exchange.method === "GET") {
    return serveImage(exchange, directory, [SESSION_PATHS.references, name]);
  }
  // No reference file is called this: a served name has an extension.
  if (name === FROM_VARIANT_SEGMENT && exchange.method === "POST") {
    return receiveWrite(exchange, "POST", (body) => {
      const added = addVariantReference(exchange.context, session, body);
      return added.ok ? sendJson(exchange, 200, added.value) : sendError(exchange, added.error);
    });
  }
  receiveWrite(exchange, "PUT", (body) => {
    const edited = editReference(exchange.context, session, name, body);
    return edited.ok ? sendJson(exchange, 200, edited.value) : sendError(exchange, edited.error);
  });
}

function routeRound(exchange: Exchange, sessionDirectory: string, roundName: string, tail: string[]) {
  const roundDirectory = join(sessionDirectory, SESSION_PATHS.rounds, roundName);
  const round = readRound(roundDirectory);
  if (!round) {
    return sendRoundMissing(exchange, roundName);
  }
  const [action, file, ...extra] = tail;
  const isGet = exchange.method === "GET";
  if (action === undefined && isGet) {
    return sendJson(exchange, 200, describeRound(roundDirectory, round));
  }
  if (action === SESSION_PATHS.variants && file !== undefined && extra.length === 0 && isGet) {
    return serveImage(exchange, sessionDirectory, [
      SESSION_PATHS.rounds,
      roundName,
      SESSION_PATHS.variants,
      file,
    ]);
  }
  if ((action === "judgments" || action === "judge") && file === undefined) {
    return routeWrite(exchange, { sessionDirectory, roundDirectory, roundName }, action);
  }
  if (action === SESSION_PATHS.attachments && file === undefined) {
    return receiveBody(
      exchange,
      "POST",
      MAX_ATTACHMENT_BYTES,
      (bytes) => storeAttachment(exchange, { sessionDirectory, roundDirectory, roundName }, bytes),
      ATTACHMENT_REFUSALS.tooLarge,
    );
  }
  // Only a name an upload could have produced is served, so nothing else put in the folder is.
  const isAttachment =
    action === SESSION_PATHS.attachments && file !== undefined && ATTACHMENT_FILE_PATTERN.test(file);
  if (isAttachment && extra.length === 0 && isGet) {
    return serveImage(exchange, sessionDirectory, [
      SESSION_PATHS.rounds,
      roundName,
      SESSION_PATHS.attachments,
      file,
    ]);
  }
  sendProblem(exchange, 404, "NOT_FOUND", "Unknown session path.");
}

/** The browser's name for an uploaded file, percent-encoded in a header; null for a paste or an unreadable name. */
function uploadedFileName(exchange: Exchange): string | null {
  const header = exchange.request.headers[FILE_NAME_HEADER];
  if (typeof header !== "string" || header === "") {
    return null;
  }
  try {
    return decodeURIComponent(header).slice(0, 255) || null;
  } catch {
    return null;
  }
}

function routeWrite(
  exchange: Exchange,
  place: { sessionDirectory: string; roundDirectory: string; roundName: string },
  action: "judgments" | "judge",
) {
  receiveWrite(exchange, action === "judgments" ? "PUT" : "POST", (body) =>
    writeToRound(exchange, place, action, body),
  );
}

/** A write with a JSON body: `write` runs with the parsed document. */
function receiveWrite(exchange: Exchange, expectedMethod: "PUT" | "POST", write: (body: unknown) => void) {
  receiveBody(exchange, expectedMethod, MAX_JSON_BYTES, (bytes) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(bytes.toString("utf8"));
    } catch {
      return sendProblem(exchange, 400, "INVALID_ARGUMENT", "The body must be JSON.");
    }
    write(parsed);
  });
}

/** Every write: checks the method and the write header, reads a body of at most `maxBytes`, then runs `write` with it. */
function receiveBody(
  exchange: Exchange,
  expectedMethod: "PUT" | "POST",
  maxBytes: number,
  write: (bytes: Buffer) => void,
  tooLargeMessage = `Request body too large; the limit is ${Math.floor(maxBytes / (1024 * 1024))} MB.`,
) {
  if (exchange.method !== expectedMethod) {
    return sendProblem(exchange, 405, "METHOD_NOT_ALLOWED", `Use ${expectedMethod}.`);
  }
  if (exchange.request.headers[WRITE_HEADER] !== "1") {
    return sendProblem(exchange, 403, "FORBIDDEN", `Missing ${WRITE_HEADER}: 1 header.`);
  }
  readBody(exchange.request, maxBytes, (bytes) => {
    if (bytes === undefined) {
      return sendProblem(exchange, 413, "INVALID_ARGUMENT", tooLargeMessage);
    }
    // This runs after the request handler has returned, so nothing above it catches what it throws.
    try {
      write(bytes);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      sendProblem(exchange, 500, "STUDIO_SERVER_ERROR", `The write failed unexpectedly: ${reason}`, true);
    }
  });
}

/** Stores an image the person attached to a note, and answers with what a judgment needs to cite it. */
function storeAttachment(
  exchange: Exchange,
  place: { sessionDirectory: string; roundDirectory: string; roundName: string },
  bytes: Buffer,
) {
  // Read the round now, not when the request began: another request may have sent it while this body arrived.
  const round = readRound(place.roundDirectory);
  if (!round) {
    return sendRoundMissing(exchange, place.roundName);
  }
  const stored = addAttachment({ ...place, round }, bytes);
  return stored.ok ? sendJson(exchange, 200, stored.value) : sendError(exchange, stored.error);
}

function writeToRound(
  exchange: Exchange,
  place: { sessionDirectory: string; roundDirectory: string; roundName: string },
  action: "judgments" | "judge",
  parsed: unknown,
) {
  // Read the round now, not when the request began: another request may have sent it while this body arrived.
  const round = readRound(place.roundDirectory);
  if (!round) {
    return sendRoundMissing(exchange, place.roundName);
  }
  const location: RoundLocation = { ...place, round };
  if (action === "judgments") {
    const saved = putJudgments(location, parsed);
    return saved.ok ? sendJson(exchange, 200, { judgments: saved.value }) : sendError(exchange, saved.error);
  }
  sendJudged(exchange, location, parsed);
}

function readRound(roundDirectory: string): RoundRecord | undefined {
  const round = roundRecordSchema.safeParse(readJson(join(roundDirectory, SESSION_PATHS.roundFile)));
  return round.success ? round.data : undefined;
}

function sendRoundMissing(exchange: Exchange, roundName: string) {
  sendProblem(
    exchange,
    404,
    "STUDIO_ROUND_MISSING",
    `Round ${roundName} is missing or its round.json is damaged.`,
  );
}

function sendJudged(exchange: Exchange, location: RoundLocation, body: unknown) {
  const note = body && typeof body === "object" && "person_note" in body ? body.person_note : null;
  if (note !== null && note !== undefined && typeof note !== "string") {
    return sendProblem(exchange, 400, "INVALID_ARGUMENT", "person_note must be a string or null.");
  }
  const direction = roundDirectionSchema
    .nullable()
    .safeParse(body && typeof body === "object" && "direction" in body ? body.direction : null);
  if (!direction.success) {
    return sendProblem(
      exchange,
      400,
      "INVALID_ARGUMENT",
      `direction must be one of ${ROUND_DIRECTION_IDS.join(", ")}, or null for none.`,
    );
  }
  const judged = judgeRound(
    location,
    { personNote: note ?? null, direction: direction.data },
    exchange.context.now(),
  );
  if (judged.ok) {
    sendJson(exchange, 200, judged.value);
  } else {
    sendError(exchange, judged.error);
  }
}

// === FILES AND EVENTS ===

/** Serves one image from the session. Each segment is checked by name and the real path must stay inside the session. */
function serveImage(exchange: Exchange, sessionDirectory: string, segments: string[]) {
  const fileName = segments.at(-1) ?? "";
  const isSafe =
    segments.every((segment) => segment !== ".." && !segment.includes("/") && !segment.includes("\\")) &&
    SAFE_FILE_NAME_PATTERN.test(fileName);
  const type = IMAGE_TYPES[extname(fileName).toLowerCase()];
  const notFound = () => sendProblem(exchange, 404, "NOT_FOUND", "Not an image in this session.");
  if (!isSafe || !type) {
    return notFound();
  }
  try {
    const real = realpathSync(join(sessionDirectory, ...segments));
    const root = realpathSync(sessionDirectory);
    if (!real.startsWith(root + sep) || !statSync(real).isFile()) {
      return notFound();
    }
    exchange.response.writeHead(200, {
      "content-type": type,
      "cache-control": "no-store",
      // An SVG opened directly would otherwise run its scripts with this origin's access to the write endpoints.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "x-content-type-options": "nosniff",
    });
    exchange.response.end(readFileSync(real));
  } catch {
    notFound();
  }
}

/** Server-sent events: one `change` event per burst of file changes under the session folder. */
function streamEvents(exchange: Exchange, directory: string, session: string): void {
  const { request, response } = exchange;
  const send = (event: string, data: unknown) =>
    response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  response.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-store",
    connection: "keep-alive",
  });
  send("open", { session });
  let timer: NodeJS.Timeout | undefined;
  let watcher: FSWatcher | undefined;
  try {
    watcher = watch(directory, { recursive: true }, () => {
      clearTimeout(timer);
      timer = setTimeout(() => send("change", { session }), SSE_DEBOUNCE_MS);
    });
  } catch {
    send("error", {
      code: "STUDIO_WATCH_FAILED",
      message: "Could not watch the session folder; reload to refresh.",
      retryable: true,
    });
  }
  request.on("close", () => {
    clearTimeout(timer);
    watcher?.close();
  });
}

/** The whole request body, or undefined when it is over `maxBytes`. */
function readBody(
  request: IncomingMessage,
  maxBytes: number,
  done: (body: Buffer | undefined) => void,
): void {
  const chunks: Buffer[] = [];
  let size = 0;
  let isTooLarge = false;
  request.on("data", (chunk: Buffer) => {
    size += chunk.length;
    if (size > maxBytes) {
      isTooLarge = true;
    } else {
      chunks.push(chunk);
    }
  });
  request.on("end", () => done(isTooLarge ? undefined : Buffer.concat(chunks)));
}

// === RESPONSES ===

const CONFLICT_CODES = new Set(["STUDIO_JUDGMENTS_LOCKED", "STUDIO_ROUND_TRANSITION"]);

function sendJson(exchange: Exchange, status: number, body: unknown): void {
  exchange.response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  exchange.response.end(JSON.stringify(body));
}

function sendProblem(
  exchange: Exchange,
  status: number,
  code: string,
  message: string,
  retryable = false,
): void {
  sendJson(exchange, status, { error: { code, message, retryable } });
}

/** A refused write: 409 when the round's state forbids it, 422 when the session's rules do, otherwise 400. */
function sendError(exchange: Exchange, error: StudioError): void {
  const { issues, ...problem } = error;
  const status = CONFLICT_CODES.has(error.code) ? 409 : issues ? 422 : 400;
  sendJson(exchange, status, issues ? { error: problem, issues } : { error: problem });
}
