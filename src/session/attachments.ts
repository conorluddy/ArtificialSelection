import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  ATTACHMENT_REFUSALS,
  attachmentFileName,
  MAX_ATTACHMENT_BYTES,
  MAX_UNCITED_ATTACHMENTS,
  SESSION_PATHS,
} from "./contract.js";
import { IMAGE_HEADER_BYTES, readImageHeader } from "./imageHeader.js";
import type { RoundLocation } from "./judgmentWrites.js";
import { validateSession } from "./readSession.js";
import { type AttachmentRecord, type JudgmentsRecord, judgmentsRecordSchema } from "./records.js";
import { fail, failWithIssues, ok, type Result } from "./result.js";
import { emptyJudgments, ensureJudgmentsEditable } from "./roundStatus.js";
import { listFiles, readJson, removeDirectoryIfEmpty, sha256OfFile } from "./sessionFiles.js";

// Images the person attaches to a note, written by the review page into rounds/<NN>/attachments/. A file is named
// by the sha256 of its bytes, so the same image is stored once and a changed file no longer matches its name.
// Storing a file says nothing about it yet: a judgment cites it through judgments.json (judgmentWrites.ts).

// === PUBLIC API ===

/**
 * Stores one image in the round and returns what a judgment needs to cite it. Idempotent: the same bytes give
 * the same file. Refused unless the round is ready and the bytes are a PNG, JPEG or WebP within the size limit.
 * A ready round keeps only its newest uncited images (MAX_UNCITED_ATTACHMENTS), so abandoned uploads do not pile up.
 */
export function addAttachment(location: RoundLocation, bytes: Uint8Array): Result<AttachmentRecord> {
  const { round, roundDirectory, sessionDirectory } = location;
  const editable = ensureJudgmentsEditable(round);
  if (!editable.ok) {
    return editable;
  }
  if (bytes.byteLength > MAX_ATTACHMENT_BYTES) {
    return fail("STUDIO_ATTACHMENT_TOO_LARGE", ATTACHMENT_REFUSALS.tooLarge);
  }
  const size = readImageHeader(bytes.subarray(0, IMAGE_HEADER_BYTES));
  if (!size || size.widthPx < 1 || size.heightPx < 1) {
    return fail("STUDIO_ATTACHMENT_FORMAT", ATTACHMENT_REFUSALS.format);
  }
  const file = attachmentFileName(createHash("sha256").update(bytes).digest("hex"), size.format);
  const attachment: AttachmentRecord = { file, width_px: size.widthPx, height_px: size.heightPx };
  const directory = join(roundDirectory, SESSION_PATHS.attachments);
  const path = join(directory, file);
  if (existsSync(path) && attachmentFileName(sha256OfFile(path), size.format) === file) {
    // Sent again, so wanted now: it counts as the newest when the uncited ones are thinned out.
    const now = new Date();
    utimesSync(path, now, now);
    removeStaleUploads(roundDirectory);
    return ok(attachment);
  }
  mkdirSync(directory, { recursive: true });
  // Through a temporary file and a rename, so the session is never read with half an image under a full name.
  const temporaryPath = join(directory, `.${file}.tmp`);
  writeFileSync(temporaryPath, bytes);
  renameSync(temporaryPath, path);
  const issues = validateSession(sessionDirectory);
  if (issues.length > 0) {
    rmSync(path, { force: true });
    removeDirectoryIfEmpty(directory);
    return failWithIssues(
      issues[0]?.code ?? "STUDIO_SCHEMA_INVALID",
      "The session has problems, so the image was not stored",
      issues,
    );
  }
  removeStaleUploads(roundDirectory);
  return ok(attachment);
}

/**
 * Deletes the round's attachment files that no judgment cites: uploads never saved on a note, and images removed
 * from one. `keepNewest` spares that many of the most recently stored. Called with none spared when the round is
 * sent, so a judged round holds exactly the images its judgments name.
 */
export function removeUncitedAttachments(
  roundDirectory: string,
  judgments: JudgmentsRecord,
  keepNewest = 0,
): string[] {
  const cited = new Set(
    judgments.judgments.flatMap((judgment) => (judgment.attachments ?? []).map(({ file }) => file)),
  );
  const directory = join(roundDirectory, SESSION_PATHS.attachments);
  const removed = listFiles(directory)
    .filter((file) => !cited.has(file))
    .map((file) => ({ file, storedAtMs: statSync(join(directory, file)).mtimeMs }))
    .sort((first, second) => second.storedAtMs - first.storedAtMs)
    .slice(keepNewest)
    .map(({ file }) => file);
  for (const file of removed) {
    rmSync(join(directory, file), { force: true });
  }
  removeDirectoryIfEmpty(directory);
  return removed;
}

// === PRIVATE HELPERS ===

/** Thins out a ready round's uncited images. Left alone when the judgments cannot be read: nothing says what is cited. */
function removeStaleUploads(roundDirectory: string): void {
  const judgmentsPath = join(roundDirectory, SESSION_PATHS.judgmentsFile);
  const stored = existsSync(judgmentsPath) ? judgmentsRecordSchema.safeParse(readJson(judgmentsPath)) : null;
  if (stored && !stored.success) {
    return;
  }
  const judgments = stored?.data ?? emptyJudgments(1);
  removeUncitedAttachments(roundDirectory, judgments, MAX_UNCITED_ATTACHMENTS);
}
