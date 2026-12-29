import { createHash } from "node:crypto";
import {
  type Dirent,
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";

// Small file helpers shared by everything that reads or writes a session folder.

// === PUBLIC API ===

/** The parsed file, or undefined when it is missing or not JSON. Shape is the caller's to check. */
export function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

/** Writes through a temporary file and a rename, so a reader never sees half a document. */
export function writeJson(path: string, value: unknown): void {
  const temporaryPath = join(dirname(path), `.${basename(path)}.tmp`);
  writeFileSync(temporaryPath, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(temporaryPath, path);
}

/**
 * Remembers a file exactly as it is, bytes and all, and returns how to put it back after a refused write. A file
 * that was absent is removed again; one that was damaged comes back damaged, not deleted.
 */
export function snapshotFile(path: string): () => void {
  const bytes = existsSync(path) && statSync(path).isFile() ? readFileSync(path) : undefined;
  return () => (bytes === undefined ? rmSync(path, { force: true }) : writeFileSync(path, bytes));
}

export function sha256OfFile(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/**
 * The same answer as sha256OfFile, without reading a file again while its size and its modified and changed
 * times are what they were. Every write validates the whole session, which checks every reference and every
 * image on a note against its checksum; without this each of those files would be read on each save.
 */
export function sha256OfUnchangedFile(path: string): string {
  const { size, mtimeNs, ctimeNs } = statSync(path, { bigint: true });
  const stamp = `${size}:${mtimeNs}:${ctimeNs}`;
  const known = knownChecksums.get(path);
  if (known?.stamp === stamp) {
    return known.sha256;
  }
  const sha256 = sha256OfFile(path);
  if (knownChecksums.size >= MAX_KNOWN_CHECKSUMS) {
    knownChecksums.clear();
  }
  knownChecksums.set(path, { stamp, sha256 });
  return sha256;
}

/** Checksums already worked out by this process, by path. Only ever a shortcut: emptied, everything is read again. */
const knownChecksums = new Map<string, { stamp: string; sha256: string }>();
const MAX_KNOWN_CHECKSUMS = 2000;

/** Sub-folder names, sorted; dot folders are skipped. Empty when the path is missing or is not a folder. */
export function listDirectories(directory: string): string[] {
  return readEntries(directory)
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort();
}

/**
 * File names directly inside a folder, sorted; dot files are skipped. Links are not followed, so a link that
 * points nowhere is left out rather than failing the read.
 */
export function listFiles(directory: string): string[] {
  return readEntries(directory)
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort();
}

/** Every file under a folder, as absolute paths. */
export function listFilesRecursively(directory: string): string[] {
  return readEntries(directory, true)
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

/** A folder's entries, or none when it is missing, is a file, or cannot be read. */
function readEntries(directory: string, recursive = false): Dirent[] {
  try {
    return readdirSync(directory, { withFileTypes: true, recursive });
  } catch {
    return [];
  }
}

export function removeDirectoryIfEmpty(directory: string): void {
  if (existsSync(directory) && readdirSync(directory).length === 0) {
    rmSync(directory, { recursive: true });
  }
}
