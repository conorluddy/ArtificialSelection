import type { ReferenceEdit, ReferenceEntry } from "./records.js";

// The rules for a reference that hold with or without a server: how it is named and what the person's edit
// changes. Nothing here touches the disk, so the review page uses the same rules when it has no server behind
// it (the project site).

// === PUBLIC API ===

/** An ID for a new reference: the slug of `stem`, with a number added when another reference has it. */
export function referenceIdFor(stem: string, entries: readonly ReferenceEntry[]): string {
  const root = slugOf(stem) || "reference";
  const taken = new Set(entries.map((entry) => entry.id));
  for (let suffix = 1; ; suffix += 1) {
    const candidate = suffix === 1 ? root : `${root}-${suffix}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
}

/** A file name without its extension: "Mood board.final.png" gives "Mood board.final". */
export function stemOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

/**
 * The person's edit from the review page applied to an entry: the note as typed (an empty one is no note), the
 * role, and retired or in use. Returns the entry itself when the edit changes nothing.
 */
export function applyReferenceEdit(
  existing: ReferenceEntry,
  edit: ReferenceEdit,
  now: string,
): ReferenceEntry {
  const note = edit.note === null || edit.note.trim() === "" ? null : edit.note;
  const isNoteChanged = note !== existing.note;
  const isRoleChanged = edit.role !== existing.role;
  if (!isNoteChanged && !isRoleChanged && edit.retired === Boolean(existing.retired_at)) {
    return existing;
  }
  const setOnPage = new Set(existing.set_on_page ?? []);
  if (isNoteChanged) {
    setOnPage.add("note");
  }
  if (isRoleChanged) {
    setOnPage.add("role");
  }
  return {
    ...existing,
    role: edit.role,
    note,
    changed_at: now,
    retired_at: edit.retired ? (existing.retired_at ?? now) : null,
    ...(setOnPage.size > 0 ? { set_on_page: [...setOnPage].sort() } : {}),
  };
}

/** The entry for an image the person added on the review page: a guide they chose, with no note yet. */
export function pageReferenceEntry(input: {
  entries: readonly ReferenceEntry[];
  /** The browser's name for the file; null for a paste. */
  fileName: string | null;
  format: "png" | "jpeg" | "webp";
  sha256: string;
  now: string;
}): ReferenceEntry {
  const id = referenceIdFor(input.fileName ? stemOf(input.fileName) : "pasted", input.entries);
  return {
    id,
    // Named after the ID, so the file name is always one the review page can serve.
    file: `${id}.${input.format === "jpeg" ? "jpg" : input.format}`,
    role: "guide",
    sha256: input.sha256,
    provenance: { kind: "page", file_name: input.fileName },
    note: null,
    added_at: input.now,
    // The person chose the role on the page, the default included, so the agent's tool leaves it alone.
    set_on_page: ["role"],
  };
}

/** The entry for a variant the person made a reference on the review page: a guide they chose, with no note yet. */
export function variantReferenceEntry(input: {
  entries: readonly ReferenceEntry[];
  session: string;
  round: number;
  variantId: string;
  /** The variant's image file name, for its extension. */
  imageFileName: string;
  sha256: string;
  now: string;
}): ReferenceEntry {
  const id = referenceIdFor(variantStem(input.round, input.variantId), input.entries);
  const dot = input.imageFileName.lastIndexOf(".");
  return {
    id,
    file: `${id}${dot > 0 ? input.imageFileName.slice(dot) : ""}`,
    role: "guide",
    sha256: input.sha256,
    provenance: { kind: "variant", session: input.session, round: input.round, variant_id: input.variantId },
    note: null,
    added_at: input.now,
    set_on_page: ["role"],
  };
}

/** What a variant's reference is named after: r02-v03. */
export function variantStem(round: number, variantId: string): string {
  return `r${String(round).padStart(2, "0")}-${variantId}`;
}

// === PRIVATE HELPERS ===

function slugOf(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}
