import { join } from "node:path";
import { SESSION_PATHS } from "./contract.js";
import {
  type ReferenceEntry,
  type ReferenceProvenance,
  type ReferenceRole,
  referenceManifestSchema,
} from "./records.js";
import { readJson } from "./sessionFiles.js";

// What the agent is told about the session's references (PRD-0014): all of those in use when a round starts,
// and what changed when a round's feedback is read. New, changed and retired are worked out from the record's
// dates against the start of a round, never stored, so they cannot disagree with the record.

// === TYPES ===

interface ReportedFields {
  id: string;
  /** Absolute path of the file. */
  path: string;
  role: ReferenceRole;
  /** The person's own words. */
  note: string | null;
  /** How it arrived: a file the agent was given, an image added on the review page, or a variant. */
  provenance: ReferenceProvenance;
}

/** A reference in use, as start_round returns it. */
export interface ReportedReference extends ReportedFields {
  /** Against the start of the latest earlier round. In round 1 every reference is new. */
  state: "new" | "changed" | "unchanged";
}

/** A reference that changed while a round was open, as get_feedback returns it. */
export interface ChangedReference extends ReportedFields {
  /** changed: a different note or role, or restored. retired: no longer followed. */
  change: "added" | "changed" | "retired";
}

// === PUBLIC API ===

/** Every reference in use, without a state: what open_session returns. */
export function referencesInUse(sessionDirectory: string): ReportedFields[] {
  return readEntries(sessionDirectory)
    .filter((entry) => !entry.retired_at)
    .map((entry) => fieldsOf(sessionDirectory, entry));
}

/**
 * For start_round: every reference in use with its state since `since`, the start of the latest earlier round
 * (null for round 1), and the ids retired since then.
 */
export function referencesForRound(
  sessionDirectory: string,
  since: string | null,
): { references: ReportedReference[]; references_retired: string[] } {
  const entries = readEntries(sessionDirectory);
  return {
    references: entries
      .filter((entry) => !entry.retired_at)
      .map((entry) => ({ ...fieldsOf(sessionDirectory, entry), state: stateSince(entry, since) })),
    references_retired: entries
      .filter((entry) => entry.retired_at && since !== null && isAfter(entry.retired_at, since))
      .map((entry) => entry.id),
  };
}

/** For get_feedback: the references added, changed or retired since `since`, the start of the judged round. */
export function referencesChangedSince(sessionDirectory: string, since: string): ChangedReference[] {
  return readEntries(sessionDirectory).flatMap((entry) => {
    const change = changeSince(entry, since);
    return change ? [{ ...fieldsOf(sessionDirectory, entry), change }] : [];
  });
}

// === PRIVATE HELPERS ===

function readEntries(sessionDirectory: string): ReferenceEntry[] {
  const manifest = referenceManifestSchema.safeParse(
    readJson(join(sessionDirectory, SESSION_PATHS.referenceManifest)),
  );
  return manifest.success ? manifest.data.references : [];
}

function fieldsOf(sessionDirectory: string, entry: ReferenceEntry): ReportedFields {
  return {
    id: entry.id,
    path: join(sessionDirectory, SESSION_PATHS.references, entry.file),
    role: entry.role,
    note: entry.note,
    provenance: entry.provenance,
  };
}

function stateSince(entry: ReferenceEntry, since: string | null): ReportedReference["state"] {
  if (since === null || isAfter(entry.added_at, since)) {
    return "new";
  }
  return entry.changed_at && isAfter(entry.changed_at, since) ? "changed" : "unchanged";
}

function changeSince(entry: ReferenceEntry, since: string): ChangedReference["change"] | undefined {
  if (entry.retired_at) {
    // Added and retired within the same round: the agent never had it, so there is nothing to tell.
    return isAfter(entry.retired_at, since) && !isAfter(entry.added_at, since) ? "retired" : undefined;
  }
  if (isAfter(entry.added_at, since)) {
    return "added";
  }
  return entry.changed_at && isAfter(entry.changed_at, since) ? "changed" : undefined;
}

/** A round that starts at the very moment a reference is added already has it, so only strictly later counts. */
function isAfter(timestamp: string, since: string): boolean {
  return Date.parse(timestamp) > Date.parse(since);
}
