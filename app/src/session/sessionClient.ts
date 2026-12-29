import type {
  AttachmentRecord,
  CategoriesRecord,
  JudgmentsRecord,
  ReferenceEdit,
  ReferenceEntry,
  ReferenceManifest,
  RoundDirection,
  RoundRecord,
  SessionBrief,
  VariantRecord,
} from "@session/records";
import type { SessionIssue } from "@session/session.types";
import { API_PREFIX, FILE_NAME_HEADER, WRITE_HEADER } from "../../../src/product";
import { fail, type Result, succeed } from "../domain/result";

// The session API of the Artificial Selection server, on loopback, and of the Vite dev server over the demo
// fixture. Documents stay in the contract's snake_case; sessionMapping.ts converts them.

// === TYPES ===

export interface SessionDocument {
  session: string;
  /** Null when brief.json is missing or failed its schema; `issues` says why. */
  brief: SessionBrief | null;
  references: ReferenceManifest | null;
  /** Null when the folder has no categories.json: the session has the default list. */
  categories: CategoriesRecord | null;
  /** Rounds whose round.json failed its schema are omitted; `issues` says why. */
  rounds: readonly RoundRecord[];
  /** Everything wrong with the session folder; empty when it is valid. */
  issues: readonly SessionIssue[];
}

export interface RoundDocument {
  round: RoundRecord;
  variants: readonly VariantRecord[];
  judgments: JudgmentsRecord | null;
}

/** What the person sends with a round: a note on the whole round and how widely the next one explores. */
export interface SentRound {
  personNote: string | null;
  direction: RoundDirection | null;
}

/** One row of `GET /__selection/sessions`, newest activity first. */
export interface SessionSummary {
  session: string;
  title: string;
  rounds: number;
  /** The latest round's folder, e.g. "02"; null before the first round. */
  latest_round: string | null;
  latest_round_status: RoundRecord["status"] | null;
  updated_at: string;
}

export interface SessionClient {
  /** Every session in the sessions folder, newest activity first. */
  listSessions(): Promise<Result<readonly SessionSummary[]>>;
  fetchSession(sessionId: string): Promise<Result<SessionDocument>>;
  /** `directory` is the round folder, e.g. "01". */
  fetchRound(sessionId: string, directory: string): Promise<Result<RoundDocument>>;
  /** Replaces the session's categories.json with the person's whole list, in their order. */
  putCategories(sessionId: string, categories: CategoriesRecord): Promise<Result<CategoriesRecord>>;
  /** Replaces the round's judgments.json; refused once the round is judged. */
  putJudgments(
    sessionId: string,
    directory: string,
    judgments: JudgmentsRecord,
  ): Promise<Result<JudgmentsRecord>>;
  /** Sends the round to the agent: locks its judgments and marks it judged. */
  judgeRound(sessionId: string, directory: string, sent: SentRound): Promise<Result<RoundDocument>>;
  /**
   * Stores an image for a note in the round folder and says what to cite it as. The same image twice is one
   * file. Refused when it is not a PNG, JPEG or WebP, when it is too large, and once the round is judged.
   */
  putAttachment(sessionId: string, directory: string, image: Blob): Promise<Result<AttachmentRecord>>;
  /**
   * Adds an image as a reference of the session: a guide with no note, for `putReference` to fill in. `fileName`
   * is the browser's name for it, null for a paste. An image that is already a reference stores nothing and
   * comes back with `created` false. Refused when it is not a PNG, JPEG or WebP, or is too large.
   */
  postReference(
    sessionId: string,
    image: Blob,
    fileName: string | null,
  ): Promise<Result<{ reference: ReferenceEntry; created: boolean }>>;
  /**
   * Makes a variant of this session a reference, its file a copy of the variant's image: a guide with no note,
   * for `putReference` to fill in. A variant whose image is already a reference comes back with `created` false.
   */
  postVariantReference(
    sessionId: string,
    round: number,
    variantFileId: string,
  ): Promise<Result<{ reference: ReferenceEntry; created: boolean }>>;
  /** The person's note, role and whether it is retired, for one reference. Allowed whatever the rounds' status. */
  putReference(
    sessionId: string,
    referenceId: string,
    edit: ReferenceEdit,
  ): Promise<Result<{ reference: ReferenceEntry }>>;
  /** Where the browser loads a variant image; `image` is relative to the round folder (variants/v01.png). */
  variantImageUrl(sessionId: string, directory: string, image: string): string;
  /** Where the browser loads a reference image; `file` is relative to references/. */
  referenceImageUrl(sessionId: string, file: string): string;
  /** Where the browser loads an image attached to a note; `file` is relative to the round's attachments folder. */
  attachmentImageUrl(sessionId: string, directory: string, file: string): string;
  /** Calls `onChange` whenever a file in the session folder changes. Returns the unsubscribe. */
  subscribe(sessionId: string, onChange: () => void): () => void;
}

// === PUBLIC API ===

export const SESSION_API_ROOT = `${API_PREFIX}/sessions`;

/** The client the app uses: same-origin fetch and EventSource. */
export function createHttpSessionClient(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): SessionClient {
  const sessionUrl = (sessionId: string) => `${SESSION_API_ROOT}/${encodeURIComponent(sessionId)}`;
  const roundUrl = (sessionId: string, directory: string) => `${sessionUrl(sessionId)}/rounds/${directory}`;
  const request = async <T>(url: string, init?: RequestInit): Promise<Result<T>> => {
    let response: Response;
    try {
      response = await fetchImpl(url, init);
    } catch (error) {
      return fail(
        "server-unavailable",
        `The studio server did not answer (${String(error)}). Is Artificial Selection still running?`,
        true,
      );
    }
    const body = (await response.json().catch(() => null)) as unknown;
    if (response.ok) {
      return succeed(body as T);
    }
    return fail(...describeServerError(response.status, body));
  };
  const write = (method: "PUT" | "POST", body: unknown): RequestInit => ({
    method,
    // The server refuses writes without this header, so a web page elsewhere cannot write judgments.
    headers: { "content-type": "application/json", [WRITE_HEADER]: "1" },
    body: JSON.stringify(body),
  });

  return {
    async listSessions() {
      const listed = await request<{ sessions: SessionSummary[] }>(SESSION_API_ROOT);
      return listed.ok ? succeed(listed.value.sessions) : listed;
    },
    fetchSession: (sessionId) => request(sessionUrl(sessionId)),
    fetchRound: (sessionId, directory) => request(roundUrl(sessionId, directory)),
    async putCategories(sessionId, categories) {
      const saved = await request<{ categories: CategoriesRecord }>(
        `${sessionUrl(sessionId)}/categories`,
        write("PUT", categories),
      );
      return saved.ok ? succeed(saved.value.categories) : saved;
    },
    async putJudgments(sessionId, directory, judgments) {
      const saved = await request<{ judgments: JudgmentsRecord }>(
        `${roundUrl(sessionId, directory)}/judgments`,
        write("PUT", judgments),
      );
      return saved.ok ? succeed(saved.value.judgments) : saved;
    },
    judgeRound: (sessionId, directory, sent) =>
      request(
        `${roundUrl(sessionId, directory)}/judge`,
        write("POST", { person_note: sent.personNote, direction: sent.direction }),
      ),
    putAttachment: (sessionId, directory, image) =>
      request(`${roundUrl(sessionId, directory)}/attachments`, {
        method: "POST",
        // The bytes as they are: the server works out the format from them, not from this type.
        headers: { "content-type": image.type || "application/octet-stream", [WRITE_HEADER]: "1" },
        body: image,
      }),
    postReference: (sessionId, image, fileName) =>
      request(`${sessionUrl(sessionId)}/references`, {
        method: "POST",
        headers: {
          "content-type": image.type || "application/octet-stream",
          [WRITE_HEADER]: "1",
          // Percent-encoded: a header carries no accents or spaces as they are.
          ...(fileName ? { [FILE_NAME_HEADER]: encodeURIComponent(fileName) } : {}),
        },
        body: image,
      }),
    postVariantReference: (sessionId, round, variantFileId) =>
      request(
        `${sessionUrl(sessionId)}/references/from-variant`,
        write("POST", { round, variant_id: variantFileId }),
      ),
    putReference: (sessionId, referenceId, edit) =>
      request(`${sessionUrl(sessionId)}/references/${encodeURIComponent(referenceId)}`, write("PUT", edit)),
    variantImageUrl: (sessionId, directory, image) =>
      `${roundUrl(sessionId, directory)}/variants/${encodeURIComponent(image.replace(/^variants\//, ""))}`,
    referenceImageUrl: (sessionId, file) => `${sessionUrl(sessionId)}/references/${encodeURIComponent(file)}`,
    attachmentImageUrl: (sessionId, directory, file) =>
      `${roundUrl(sessionId, directory)}/attachments/${encodeURIComponent(file)}`,
    subscribe(sessionId, onChange) {
      if (typeof EventSource === "undefined") {
        return () => undefined;
      }
      const events = new EventSource(`${sessionUrl(sessionId)}/events`);
      events.addEventListener("change", onChange);
      return () => events.close();
    },
  };
}

// === PRIVATE HELPERS ===

function describeServerError(
  status: number,
  body: unknown,
): [code: "not-found" | "locked" | "invalid-input" | "server-failed", message: string, retryable: boolean] {
  const error = (body as { error?: { code?: string; message?: string; retryable?: boolean } } | null)?.error;
  const message = error?.message ?? `The studio server answered ${status}.`;
  if (status === 404) {
    return ["not-found", message, false];
  }
  if (status === 409) {
    return ["locked", message, false];
  }
  // 413: an image over the size limit.
  if (status === 400 || status === 413 || status === 422) {
    return ["invalid-input", message, false];
  }
  return ["server-failed", message, error?.retryable ?? status >= 500];
}
