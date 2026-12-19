import { copyFileSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { SESSION_PATHS, SESSION_SCHEMA_VERSION } from "./contract.js";
import { validateSession } from "./readSession.js";
import {
  type ReferenceEntry,
  type ReferenceManifest,
  type ReferenceRole,
  referenceManifestSchema,
} from "./records.js";
import { fail, failWithIssues, ok, type Result } from "./result.js";
import { readJson, sha256OfFile, snapshotFile, writeJson } from "./sessionFiles.js";
import { type StudioContext, sessionDirectoryFor } from "./sessionOperations.js";

// Copies one reference file into <session>/references/ and records it in references.json. The note is the
// person's own words only; anything the agent observes about a reference never goes here.

// === TYPES ===

export interface ReferenceRequest {
  /** Path to the file the person gave. */
  file: string;
  /** Defaults to guide for a new reference; left as it is for one already recorded. */
  role?: ReferenceRole | undefined;
  /** The person's words, stored verbatim. Left out, an existing note is kept. */
  note?: string | undefined;
}

export interface AddedReference {
  session: string;
  reference: ReferenceEntry;
  /** False when the same file was already recorded. */
  created: boolean;
  /** True when an existing entry's note or role was updated. */
  changed: boolean;
}

// === PUBLIC API ===

/** Idempotent: the same file content from the same path is recorded once. A new note or role updates that entry. */
export function addReference(
  context: StudioContext,
  session: string,
  request: ReferenceRequest,
): Result<AddedReference> {
  const directory = sessionDirectoryFor(context.rootDirectory, session);
  if (!existsSync(join(directory, SESSION_PATHS.brief))) {
    return fail(
      "STUDIO_BRIEF_MISSING",
      `No session ${session}. Create it with open_session and a brief first.`,
    );
  }
  const sourcePath = resolve(request.file);
  if (!existsSync(sourcePath) || !statSync(sourcePath).isFile()) {
    return fail(
      "STUDIO_REFERENCE_SOURCE_MISSING",
      `No file at ${sourcePath}. Pass the absolute path of the reference image; ask the person for it rather than inventing one.`,
    );
  }
  const manifestPath = join(directory, SESSION_PATHS.referenceManifest);
  const stored = existsSync(manifestPath)
    ? referenceManifestSchema.safeParse(readJson(manifestPath))
    : undefined;
  if (stored && !stored.success) {
    return failWithIssues(
      "STUDIO_REFERENCES_UNREADABLE",
      "references.json is damaged",
      validateSession(directory),
    );
  }
  const previous = stored?.data;
  const manifest: ReferenceManifest = previous ?? { schema_version: SESSION_SCHEMA_VERSION, references: [] };
  const sha256 = sha256OfFile(sourcePath);
  const existing = manifest.references.find(
    (entry) => entry.provenance.source_path === sourcePath && entry.sha256 === sha256,
  );
  if (existing) {
    return updateExisting(session, manifestPath, manifest, existing, request);
  }

  const name = basename(sourcePath);
  const id = uniqueId(slug(basename(name, extname(name))), manifest.references);
  const referencesDirectory = join(directory, SESSION_PATHS.references);
  // Named after the ID, so the file name is always one the review page can serve.
  const fileName = `${id}${extname(name).replace(/[^A-Za-z0-9.]/g, "")}`;
  const entry: ReferenceEntry = {
    id,
    file: fileName,
    role: request.role ?? "guide",
    sha256,
    provenance: { kind: "file", source_path: sourcePath },
    note: request.note ?? null,
    added_at: context.now().toISOString(),
  };
  const destination = join(referencesDirectory, fileName);
  mkdirSync(referencesDirectory, { recursive: true });
  const restoreManifest = snapshotFile(manifestPath);
  copyFileSync(sourcePath, destination);
  writeJson(manifestPath, { ...manifest, references: [...manifest.references, entry] });
  const issues = validateSession(directory);
  if (issues.length > 0) {
    rmSync(destination, { force: true });
    restoreManifest();
    return failWithIssues(
      "STUDIO_SCHEMA_INVALID",
      "The reference made the session invalid, so it was not added",
      issues,
    );
  }
  return ok({ session, reference: entry, created: true, changed: false });
}

// === PRIVATE HELPERS ===

/** The file is already recorded: update its note or role if the request brings a different one. */
function updateExisting(
  session: string,
  manifestPath: string,
  manifest: ReferenceManifest,
  existing: ReferenceEntry,
  request: ReferenceRequest,
): Result<AddedReference> {
  const updated: ReferenceEntry = {
    ...existing,
    role: request.role ?? existing.role,
    note: request.note ?? existing.note,
  };
  const isChanged = updated.role !== existing.role || updated.note !== existing.note;
  if (isChanged) {
    const references = manifest.references.map((entry) => (entry.id === existing.id ? updated : entry));
    writeJson(manifestPath, { ...manifest, references });
  }
  return ok({ session, reference: updated, created: false, changed: isChanged });
}

function uniqueId(base: string, entries: ReferenceEntry[]): string {
  const root = base || "reference";
  const taken = new Set(entries.map((entry) => entry.id));
  for (let suffix = 1; ; suffix += 1) {
    const candidate = suffix === 1 ? root : `${root}-${suffix}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
}

function slug(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}
