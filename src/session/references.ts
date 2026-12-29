import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, extname, join, relative, resolve, sep } from "node:path";
import {
  MAX_REFERENCE_UPLOAD_BYTES,
  REFERENCE_REFUSALS,
  ROUND_DIRECTORY_PATTERN,
  SESSION_ID_PATTERN,
  SESSION_PATHS,
  SESSION_SCHEMA_VERSION,
} from "./contract.js";
import { IMAGE_HEADER_BYTES, readImageHeader } from "./imageHeader.js";
import { validateSession } from "./readSession.js";
import {
  type ReferenceEntry,
  type ReferenceManifest,
  type ReferenceProvenance,
  type ReferenceRole,
  referenceEditSchema,
  referenceManifestSchema,
} from "./records.js";
import { fail, failWithIssues, ok, type Result } from "./result.js";
import { readJson, sha256OfFile, snapshotFile, writeJson } from "./sessionFiles.js";
import { type StudioContext, sessionDirectoryFor } from "./sessionOperations.js";
import { readVariantRecords } from "./variants.js";

// The session's references: files in <session>/references/ recorded in references.json. Two writers: the agent's
// add_reference, which copies a file it was given, and the review page, which adds an image and lets the person
// edit the note, switch the role, retire and restore (ADR-0012). The note is the person's own words only;
// anything the agent observes about a reference never goes here. A reference is found by the checksum of its
// bytes, so the same image is one reference however it arrives.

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
  /** False when the same content was already recorded. */
  created: boolean;
  /** True when an existing entry's note or role was updated. */
  changed: boolean;
  /** What the request asked to change and was left as the person set it, each with the reason. */
  kept: string[];
}

export interface EditedReference {
  session: string;
  reference: ReferenceEntry;
  changed: boolean;
}

// === PUBLIC API ===

/**
 * The agent's way in. Idempotent: the same content is recorded once, and a new note or role updates that entry,
 * except what the person set on the review page and a reference they retired, which are returned as they stand.
 */
export function addReference(
  context: StudioContext,
  session: string,
  request: ReferenceRequest,
): Result<AddedReference> {
  const sourcePath = resolve(request.file);
  if (!existsSync(sourcePath) || !statSync(sourcePath).isFile()) {
    return fail(
      "STUDIO_REFERENCE_SOURCE_MISSING",
      `No file at ${sourcePath}. Pass the absolute path of the reference image; ask the person for it rather than inventing one.`,
    );
  }
  const loaded = loadManifest(context, session);
  if (!loaded.ok) {
    return loaded;
  }
  const { manifest } = loaded.value;
  const sha256 = sha256OfFile(sourcePath);
  const existing = manifest.references.find((entry) => entry.sha256 === sha256);
  if (existing) {
    return updateFromAgent(context, session, loaded.value, existing, request);
  }
  const variant = variantAt(context.rootDirectory, sourcePath);
  const name = basename(sourcePath);
  const extension = extname(name).replace(/[^A-Za-z0-9.]/g, "");
  const stem = variant
    ? `r${String(variant.round).padStart(2, "0")}-${variant.variant_id}`
    : slug(basename(name, extname(name)));
  return storeNew(context, session, loaded.value, {
    stem,
    extension,
    sha256,
    role: request.role ?? "guide",
    note: request.note ?? null,
    provenance: variant ?? { kind: "file", source_path: sourcePath },
    write: (destination) => copyFileSync(sourcePath, destination),
  });
}

/**
 * The review page's way in: the bytes of an image the person dropped, pasted or chose. It starts as a guide with
 * no note; the page then sends what the person gave it (editReference). Content that is already a reference
 * stores nothing and returns that reference, retired or not.
 */
export function addPageReference(
  context: StudioContext,
  session: string,
  bytes: Uint8Array,
  fileName: string | null,
): Result<AddedReference> {
  if (bytes.byteLength > MAX_REFERENCE_UPLOAD_BYTES) {
    return fail("STUDIO_REFERENCE_TOO_LARGE", REFERENCE_REFUSALS.tooLarge);
  }
  const header = readImageHeader(bytes.subarray(0, IMAGE_HEADER_BYTES));
  if (!header || header.widthPx < 1 || header.heightPx < 1) {
    return fail("STUDIO_REFERENCE_FORMAT", REFERENCE_REFUSALS.format);
  }
  const loaded = loadManifest(context, session);
  if (!loaded.ok) {
    return loaded;
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const existing = loaded.value.manifest.references.find((entry) => entry.sha256 === sha256);
  if (existing) {
    return ok({ session, reference: existing, created: false, changed: false, kept: [] });
  }
  return storeNew(context, session, loaded.value, {
    stem: fileName ? slug(basename(fileName, extname(fileName))) : "pasted",
    extension: header.format === "jpeg" ? ".jpg" : `.${header.format}`,
    sha256,
    role: "guide",
    note: null,
    provenance: { kind: "page", file_name: fileName },
    // The person chose the role on the page, the default included, so the agent's tool leaves it alone.
    setOnPage: ["role"],
    write: (destination) => writeFileSync(destination, bytes),
  });
}

/**
 * The person's edit from the review page: the note, the role and whether it is retired, all at once. Allowed
 * whatever the rounds' status, and it touches nothing inside rounds/. A note is stored as typed; an empty one
 * is no note.
 */
export function editReference(
  context: StudioContext,
  session: string,
  id: string,
  body: unknown,
): Result<EditedReference> {
  const edit = referenceEditSchema.safeParse(body);
  if (!edit.success) {
    return fail(
      "INVALID_ARGUMENT",
      'Send { "role": "fixed" or "guide", "note": text or null, "retired": true or false }.',
    );
  }
  const loaded = loadManifest(context, session);
  if (!loaded.ok) {
    return loaded;
  }
  const existing = loaded.value.manifest.references.find((entry) => entry.id === id);
  if (!existing) {
    return fail("STUDIO_REFERENCE_UNKNOWN", `Session ${session} has no reference "${id}". Reload the page.`);
  }
  const now = context.now().toISOString();
  const note = edit.data.note === null || edit.data.note.trim() === "" ? null : edit.data.note;
  const isRetired = Boolean(existing.retired_at);
  const setOnPage = new Set(existing.set_on_page ?? []);
  if (note !== existing.note) {
    setOnPage.add("note");
  }
  if (edit.data.role !== existing.role) {
    setOnPage.add("role");
  }
  const isChanged =
    note !== existing.note || edit.data.role !== existing.role || edit.data.retired !== isRetired;
  if (!isChanged) {
    return ok({ session, reference: existing, changed: false });
  }
  const updated: ReferenceEntry = {
    ...existing,
    role: edit.data.role,
    note,
    changed_at: now,
    retired_at: edit.data.retired ? (existing.retired_at ?? now) : null,
    ...(setOnPage.size > 0 ? { set_on_page: [...setOnPage].sort() } : {}),
  };
  const written = replaceEntry(loaded.value, updated);
  return written.ok ? ok({ session, reference: updated, changed: true }) : written;
}

// === PRIVATE HELPERS ===

interface LoadedManifest {
  directory: string;
  manifestPath: string;
  manifest: ReferenceManifest;
}

interface NewReference {
  /** What the id is made from; a number is added when it is taken. */
  stem: string;
  /** With its dot, or empty. */
  extension: string;
  sha256: string;
  role: ReferenceRole;
  note: string | null;
  provenance: ReferenceProvenance;
  setOnPage?: ReferenceEntry["set_on_page"];
  /** Puts the file at its place in references/. */
  write(destination: string): void;
}

function loadManifest(context: StudioContext, session: string): Result<LoadedManifest> {
  const directory = sessionDirectoryFor(context.rootDirectory, session);
  if (!existsSync(join(directory, SESSION_PATHS.brief))) {
    return fail(
      "STUDIO_BRIEF_MISSING",
      `No session ${session}. Create it with open_session and a brief first.`,
    );
  }
  const manifestPath = join(directory, SESSION_PATHS.referenceManifest);
  if (!existsSync(manifestPath)) {
    return ok({
      directory,
      manifestPath,
      manifest: { schema_version: SESSION_SCHEMA_VERSION, references: [] },
    });
  }
  const stored = referenceManifestSchema.safeParse(readJson(manifestPath));
  return stored.success
    ? ok({ directory, manifestPath, manifest: stored.data })
    : failWithIssues(
        "STUDIO_REFERENCES_UNREADABLE",
        "references.json is damaged",
        validateSession(directory),
      );
}

/** Copies or writes the file, records it, and takes both back if the session is no longer valid. */
function storeNew(
  context: StudioContext,
  session: string,
  loaded: LoadedManifest,
  added: NewReference,
): Result<AddedReference> {
  const { directory, manifestPath, manifest } = loaded;
  const id = uniqueId(added.stem, manifest.references);
  // Named after the ID, so the file name is always one the review page can serve.
  const fileName = `${id}${added.extension}`;
  const entry: ReferenceEntry = {
    id,
    file: fileName,
    role: added.role,
    sha256: added.sha256,
    provenance: added.provenance,
    note: added.note,
    added_at: context.now().toISOString(),
    ...(added.setOnPage ? { set_on_page: added.setOnPage } : {}),
  };
  const referencesDirectory = join(directory, SESSION_PATHS.references);
  const destination = join(referencesDirectory, fileName);
  mkdirSync(referencesDirectory, { recursive: true });
  const restoreManifest = snapshotFile(manifestPath);
  // Through a temporary file and a rename, so the session is never read with half an image under a full name.
  const temporaryPath = join(referencesDirectory, `.${fileName}.tmp`);
  added.write(temporaryPath);
  renameSync(temporaryPath, destination);
  writeManifest(manifestPath, [...manifest.references, entry]);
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
  return ok({ session, reference: entry, created: true, changed: false, kept: [] });
}

/** The content is already recorded: take the agent's note or role, except where the person has the say. */
function updateFromAgent(
  context: StudioContext,
  session: string,
  loaded: LoadedManifest,
  existing: ReferenceEntry,
  request: ReferenceRequest,
): Result<AddedReference> {
  if (existing.retired_at) {
    return ok({
      session,
      reference: existing,
      created: false,
      changed: false,
      kept: [
        "retired: the person retired this reference on the review page. It is no longer followed, and only they can restore it there.",
      ],
    });
  }
  const setOnPage = existing.set_on_page ?? [];
  const kept: string[] = [];
  const isRoleKept =
    request.role !== undefined && request.role !== existing.role && setOnPage.includes("role");
  const isNoteKept =
    request.note !== undefined &&
    request.note !== existing.note &&
    setOnPage.includes("note") &&
    Boolean(existing.note);
  if (isRoleKept) {
    kept.push(`role: the person set it to ${existing.role} on the review page.`);
  }
  if (isNoteKept) {
    kept.push("note: the person wrote it on the review page. Their words there are the ones to follow.");
  }
  const role = isRoleKept ? existing.role : (request.role ?? existing.role);
  const note = isNoteKept ? existing.note : (request.note ?? existing.note);
  const isChanged = role !== existing.role || note !== existing.note;
  if (!isChanged) {
    return ok({ session, reference: existing, created: false, changed: false, kept });
  }
  const updated: ReferenceEntry = { ...existing, role, note, changed_at: context.now().toISOString() };
  const written = replaceEntry(loaded, updated);
  return written.ok ? ok({ session, reference: updated, created: false, changed: true, kept }) : written;
}

function replaceEntry(loaded: LoadedManifest, updated: ReferenceEntry): Result<true> {
  const restoreManifest = snapshotFile(loaded.manifestPath);
  writeManifest(
    loaded.manifestPath,
    loaded.manifest.references.map((entry) => (entry.id === updated.id ? updated : entry)),
  );
  const issues = validateSession(loaded.directory);
  if (issues.length > 0) {
    restoreManifest();
    return failWithIssues(
      "STUDIO_SCHEMA_INVALID",
      "The change made the session invalid, so it was not saved",
      issues,
    );
  }
  return ok(true);
}

function writeManifest(manifestPath: string, references: ReferenceEntry[]): void {
  const manifest: ReferenceManifest = { schema_version: SESSION_SCHEMA_VERSION, references };
  writeJson(manifestPath, manifest);
}

/**
 * The variant whose image this path is, in any session under the root, or undefined. By path, not by content:
 * <root>/selection/<session>/rounds/<NN>/variants/<file>, where a variant record of that round names the file.
 */
function variantAt(
  rootDirectory: string,
  sourcePath: string,
): Extract<ReferenceProvenance, { kind: "variant" }> | undefined {
  const sessionsDirectory = join(rootDirectory, SESSION_PATHS.root);
  if (!existsSync(sessionsDirectory)) {
    return undefined;
  }
  const parts = relative(realpathSync(sessionsDirectory), realpathSync(sourcePath)).split(sep);
  const [session, rounds, roundName, variants, file] = parts;
  const isVariantPath =
    parts.length === 5 &&
    session !== undefined &&
    SESSION_ID_PATTERN.test(session) &&
    rounds === SESSION_PATHS.rounds &&
    roundName !== undefined &&
    ROUND_DIRECTORY_PATTERN.test(roundName) &&
    variants === SESSION_PATHS.variants;
  if (!isVariantPath) {
    return undefined;
  }
  const variantsDirectory = join(sessionsDirectory, session, rounds, roundName, variants);
  const record = readVariantRecords(variantsDirectory).find(
    (variant) => variant.image === `${SESSION_PATHS.variants}/${file}`,
  );
  return record ? { kind: "variant", session, round: Number(roundName), variant_id: record.id } : undefined;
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
