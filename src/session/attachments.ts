import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { attachmentFileName, MAX_ATTACHMENT_BYTES, SESSION_PATHS } from "./contract.js";
import { IMAGE_HEADER_BYTES, readImageHeader } from "./imageHeader.js";
import type { RoundLocation } from "./judgmentWrites.js";
import { validateSession } from "./readSession.js";
import type { AttachmentRecord, JudgmentsRecord } from "./records.js";
import { fail, failWithIssues, ok, type Result } from "./result.js";
import { ensureJudgmentsEditable } from "./roundStatus.js";
import { listFiles, removeDirectoryIfEmpty, sha256OfFile } from "./sessionFiles.js";

// Images the person attaches to a note, written by the review page into rounds/<NN>/attachments/. A file is named
// by the sha256 of its bytes, so the same image is stored once and a changed file no longer matches its name.
// Storing a file says nothing about it yet: a judgment cites it through judgments.json (judgmentWrites.ts).

// === PUBLIC API ===

/**
 * Stores one image in the round and returns what a judgment needs to cite it. Idempotent: the same bytes give
 * the same file. Refused unless the round is ready and the bytes are a PNG, JPEG or WebP within the size limit.
 */
export function addAttachment(location: RoundLocation, bytes: Uint8Array): Result<AttachmentRecord> {
  const { round, roundDirectory, sessionDirectory } = location;
  const editable = ensureJudgmentsEditable(round);
  if (!editable.ok) {
    return editable;
  }
  if (bytes.byteLength > MAX_ATTACHMENT_BYTES) {
    return fail(
      "STUDIO_ATTACHMENT_TOO_LARGE",
      `The image is ${megabytes(bytes.byteLength)} MB; an image on a note can be at most ${megabytes(MAX_ATTACHMENT_BYTES)} MB. Attach a smaller copy or a crop of the part that matters.`,
    );
  }
  const size = readImageHeader(bytes.subarray(0, IMAGE_HEADER_BYTES));
  if (!size || size.widthPx < 1 || size.heightPx < 1) {
    return fail(
      "STUDIO_ATTACHMENT_FORMAT",
      "Only a PNG, JPEG or WebP image can be attached to a note. Save or export the image as one of those and attach it again.",
    );
  }
  const file = attachmentFileName(createHash("sha256").update(bytes).digest("hex"), size.format);
  const attachment: AttachmentRecord = { file, width_px: size.widthPx, height_px: size.heightPx };
  const directory = join(roundDirectory, SESSION_PATHS.attachments);
  const path = join(directory, file);
  if (existsSync(path) && attachmentFileName(sha256OfFile(path), size.format) === file) {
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
  return ok(attachment);
}

/**
 * Deletes the round's attachment files that no judgment cites: uploads never saved on a note, and images removed
 * from one. Called when the round is sent, so a judged round holds exactly the images its judgments name.
 */
export function removeUncitedAttachments(roundDirectory: string, judgments: JudgmentsRecord): string[] {
  const cited = new Set(
    judgments.judgments.flatMap((judgment) => (judgment.attachments ?? []).map(({ file }) => file)),
  );
  const directory = join(roundDirectory, SESSION_PATHS.attachments);
  const removed = listFiles(directory).filter((file) => !cited.has(file));
  for (const file of removed) {
    rmSync(join(directory, file), { force: true });
  }
  removeDirectoryIfEmpty(directory);
  return removed;
}

// === PRIVATE HELPERS ===

function megabytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "");
}
