import {
  ATTACHMENT_REFUSALS,
  attachmentFileName,
  MAX_ATTACHMENT_BYTES,
  MAX_REFERENCE_UPLOAD_BYTES,
  REFERENCE_REFUSALS,
  SESSION_SCHEMA_VERSION,
} from "@session/contract";
import { IMAGE_HEADER_BYTES, readImageHeader } from "@session/imageHeader";
import type { JudgmentsRecord } from "@session/records";
import { applyReferenceEdit, pageReferenceEntry, variantReferenceEntry } from "@session/referenceRules";
import {
  emptyJudgments,
  ensureJudgmentsEditable,
  lockJudgments,
  markRoundJudged,
} from "@session/roundStatus";
import { fail, succeed } from "../domain/result";
import type { RoundDocument, SessionClient, SessionDocument } from "./sessionClient";

// An in-memory server: the same answers and refusals as the real one, without HTTP. Tests use it, and so does
// the project site, which has no server behind it (staticSessionClient.ts).

// === TYPES ===

export interface MemorySession {
  session: Omit<SessionDocument, "rounds">;
  rounds: RoundDocument[];
}

export interface MemorySessionClient extends SessionClient {
  /** The documents as the "server" holds them; tests edit them, then call `emitChange`. */
  sessions: Map<string, MemorySession>;
  emitChange(sessionId: string): void;
  /** Every PUT of judgments, for assertions. */
  putLog: { sessionId: string; directory: string; judgments: JudgmentsRecord }[];
  /** When set, writes fail with this message. */
  failWritesWith: string | null;
  /** The address of an image attached through this client, for as long as the tab is open. */
  uploadedImageUrl(sessionId: string, directory: string, file: string): string | undefined;
  /** The address of a reference added through this client, for as long as the tab is open. */
  uploadedReferenceUrl(sessionId: string, file: string): string | undefined;
  /** The variant a reference was made from through this client: its round folder and its image in it. */
  variantOfReference(sessionId: string, file: string): { directory: string; image: string } | undefined;
}

// === PUBLIC API ===

/** `now` stamps a round when it is sent; fixed by default so tests are repeatable. */
export function createMemorySessionClient(
  initial: readonly MemorySession[],
  now: () => string = () => "2026-12-02T00:00:00.000Z",
): MemorySessionClient {
  const sessions = new Map(initial.map((entry) => [entry.session.session, structuredClone(entry)]));
  const listeners = new Map<string, Set<() => void>>();
  const roundOf = (sessionId: string, directory: string) =>
    sessions.get(sessionId)?.rounds.find((round) => round.round.number === Number(directory));
  /** Attached images, held as object URLs: there is no folder to keep them in. */
  const uploads = new Map<string, string>();
  const uploadKey = (sessionId: string, directory: string, file: string) =>
    `${sessionId}/${directory}/${file}`;

  const referenceKey = (sessionId: string, file: string) => `${sessionId}/references/${file}`;
  /** References made from a variant here: there is no file to copy, so each shows its variant's image. */
  const variantReferences = new Map<string, { directory: string; image: string }>();

  const client: MemorySessionClient = {
    sessions,
    putLog: [],
    failWritesWith: null,
    emitChange(sessionId) {
      for (const listener of listeners.get(sessionId) ?? []) {
        listener();
      }
    },
    async listSessions() {
      const summaries = [...sessions.values()].flatMap(({ session, rounds }) => {
        const { brief } = session;
        if (!brief) {
          return [];
        }
        const latest = rounds.at(-1)?.round ?? null;
        const timestamps = [
          brief.created_at,
          ...rounds.flatMap(({ round }) =>
            Object.entries(round).flatMap(([key, value]) =>
              key.endsWith("_at") && typeof value === "string" ? [value] : [],
            ),
          ),
        ];
        return {
          session: session.session,
          title: brief.title,
          rounds: rounds.length,
          latest_round: latest ? String(latest.number).padStart(2, "0") : null,
          latest_round_status: latest?.status ?? null,
          updated_at: timestamps.sort().at(-1) ?? brief.created_at,
        };
      });
      return succeed(summaries.sort((first, second) => second.updated_at.localeCompare(first.updated_at)));
    },
    async fetchSession(sessionId) {
      const found = sessions.get(sessionId);
      if (!found) {
        return fail("not-found", `No session ${sessionId}.`);
      }
      return succeed(structuredClone({ ...found.session, rounds: found.rounds.map((round) => round.round) }));
    },
    async fetchRound(sessionId, directory) {
      const round = roundOf(sessionId, directory);
      return round ? succeed(structuredClone(round)) : fail("not-found", `No round ${directory}.`);
    },
    async putCategories(sessionId, categories) {
      const found = sessions.get(sessionId);
      if (!found) {
        return fail("not-found", `No session ${sessionId}.`);
      }
      if (client.failWritesWith) {
        return fail("server-failed", client.failWritesWith, true);
      }
      found.session.categories = structuredClone(categories);
      return succeed(categories);
    },
    async putJudgments(sessionId, directory, judgments) {
      const round = roundOf(sessionId, directory);
      if (!round) {
        return fail("not-found", `No round ${directory}.`);
      }
      if (client.failWritesWith) {
        return fail("server-failed", client.failWritesWith, true);
      }
      const editable = ensureJudgmentsEditable(round.round);
      if (!editable.ok) {
        return fail("locked", editable.error.message);
      }
      client.putLog.push({ sessionId, directory, judgments: structuredClone(judgments) });
      round.judgments = structuredClone(judgments);
      return succeed(judgments);
    },
    async judgeRound(sessionId, directory, sent) {
      const round = roundOf(sessionId, directory);
      if (!round) {
        return fail("not-found", `No round ${directory}.`);
      }
      if (client.failWritesWith) {
        return fail("server-failed", client.failWritesWith, true);
      }
      const judged = markRoundJudged(round.round, { ...sent, at: now() });
      if (!judged.ok) {
        return fail("locked", judged.error.message);
      }
      round.round = judged.value;
      round.judgments = lockJudgments(round.judgments ?? emptyJudgments(round.round.number));
      return succeed(structuredClone(round));
    },
    async putAttachment(sessionId, directory, image) {
      const round = roundOf(sessionId, directory);
      if (!round) {
        return fail("not-found", `No round ${directory}.`);
      }
      if (client.failWritesWith) {
        return fail("server-failed", client.failWritesWith, true);
      }
      const editable = ensureJudgmentsEditable(round.round);
      if (!editable.ok) {
        return fail("locked", editable.error.message);
      }
      if (image.size > MAX_ATTACHMENT_BYTES) {
        return fail("invalid-input", ATTACHMENT_REFUSALS.tooLarge);
      }
      const bytes = new Uint8Array(await image.arrayBuffer());
      const size = readImageHeader(bytes.subarray(0, IMAGE_HEADER_BYTES));
      if (!size) {
        return fail("invalid-input", ATTACHMENT_REFUSALS.format);
      }
      const file = attachmentFileName(await sha256Of(bytes), size.format);
      const key = uploadKey(sessionId, directory, file);
      // Where there are no object URLs, the image gets the address a server would serve it at.
      if (!uploads.has(key) && typeof URL.createObjectURL === "function") {
        uploads.set(key, URL.createObjectURL(image));
      }
      return succeed({ file, width_px: size.widthPx, height_px: size.heightPx });
    },
    async postReference(sessionId, image, fileName) {
      const found = sessions.get(sessionId);
      if (!found) {
        return fail("not-found", `No session ${sessionId}.`);
      }
      if (client.failWritesWith) {
        return fail("server-failed", client.failWritesWith, true);
      }
      if (image.size > MAX_REFERENCE_UPLOAD_BYTES) {
        return fail("invalid-input", REFERENCE_REFUSALS.tooLarge);
      }
      const bytes = new Uint8Array(await image.arrayBuffer());
      const header = readImageHeader(bytes.subarray(0, IMAGE_HEADER_BYTES));
      if (!header) {
        return fail("invalid-input", REFERENCE_REFUSALS.format);
      }
      const sha256 = await sha256Of(bytes);
      const entries = found.session.references?.references ?? [];
      const existing = entries.find((entry) => entry.sha256 === sha256);
      if (existing) {
        return succeed({ reference: structuredClone(existing), created: false });
      }
      const reference = pageReferenceEntry({ entries, fileName, format: header.format, sha256, now: now() });
      found.session.references = {
        schema_version: SESSION_SCHEMA_VERSION,
        references: [...entries, reference],
      };
      if (typeof URL.createObjectURL === "function") {
        uploads.set(referenceKey(sessionId, reference.file), URL.createObjectURL(image));
      }
      return succeed({ reference: structuredClone(reference), created: true });
    },
    async postVariantReference(sessionId, round, variantFileId) {
      const found = sessions.get(sessionId);
      const directory = String(round).padStart(2, "0");
      const variant = roundOf(sessionId, directory)?.variants.find((record) => record.id === variantFileId);
      if (!found || !variant) {
        return fail(
          "invalid-input",
          `Round ${round} of session ${sessionId} has no variant "${variantFileId}". Reload the page.`,
        );
      }
      if (client.failWritesWith) {
        return fail("server-failed", client.failWritesWith, true);
      }
      // There are no bytes to hash here, so the variant's place stands in for its content.
      const identity = new TextEncoder().encode(`variant:${sessionId}/${directory}/${variantFileId}`);
      const sha256 = await sha256Of(identity);
      const entries = found.session.references?.references ?? [];
      const existing = entries.find((entry) => entry.sha256 === sha256);
      if (existing) {
        return succeed({ reference: structuredClone(existing), created: false });
      }
      const reference = variantReferenceEntry({
        entries,
        session: sessionId,
        round,
        variantId: variantFileId,
        imageFileName: variant.image,
        sha256,
        now: now(),
      });
      found.session.references = {
        schema_version: SESSION_SCHEMA_VERSION,
        references: [...entries, reference],
      };
      variantReferences.set(referenceKey(sessionId, reference.file), { directory, image: variant.image });
      return succeed({ reference: structuredClone(reference), created: true });
    },
    async putReference(sessionId, referenceId, edit) {
      const manifest = sessions.get(sessionId)?.session.references;
      const existing = manifest?.references.find((entry) => entry.id === referenceId);
      if (!manifest || !existing) {
        return fail(
          "invalid-input",
          `Session ${sessionId} has no reference "${referenceId}". Reload the page.`,
        );
      }
      if (client.failWritesWith) {
        return fail("server-failed", client.failWritesWith, true);
      }
      const reference = applyReferenceEdit(existing, edit, now());
      manifest.references = manifest.references.map((entry) =>
        entry.id === referenceId ? reference : entry,
      );
      return succeed({ reference: structuredClone(reference) });
    },
    uploadedImageUrl: (sessionId, directory, file) => uploads.get(uploadKey(sessionId, directory, file)),
    uploadedReferenceUrl: (sessionId, file) => uploads.get(referenceKey(sessionId, file)),
    variantOfReference: (sessionId, file) => variantReferences.get(referenceKey(sessionId, file)),
    variantImageUrl: (sessionId, directory, image) =>
      `/__selection/sessions/${sessionId}/rounds/${directory}/${image}`,
    referenceImageUrl(sessionId, file) {
      const variant = client.variantOfReference(sessionId, file);
      return (
        client.uploadedReferenceUrl(sessionId, file) ??
        (variant ? client.variantImageUrl(sessionId, variant.directory, variant.image) : undefined) ??
        `/__selection/sessions/${sessionId}/references/${file}`
      );
    },
    attachmentImageUrl: (sessionId, directory, file) =>
      client.uploadedImageUrl(sessionId, directory, file) ??
      `/__selection/sessions/${sessionId}/rounds/${directory}/attachments/${file}`,
    subscribe(sessionId, onChange) {
      const set = listeners.get(sessionId) ?? new Set();
      set.add(onChange);
      listeners.set(sessionId, set);
      return () => set.delete(onChange);
    },
  };
  return client;
}

// === PRIVATE HELPERS ===

async function sha256Of(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
