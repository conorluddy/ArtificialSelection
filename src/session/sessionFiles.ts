import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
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

/** Puts a file back as it was before a refused write: the earlier document, or nothing. */
export function restoreJson(path: string, previous: unknown): void {
  if (previous === undefined) {
    rmSync(path, { force: true });
  } else {
    writeJson(path, previous);
  }
}

export function sha256OfFile(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** Sub-folder names, sorted; dot folders are skipped. */
export function listDirectories(directory: string): string[] {
  if (!existsSync(directory)) {
    return [];
  }
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort();
}

/** File names directly inside a folder, sorted; dot files are skipped. */
export function listFiles(directory: string): string[] {
  if (!existsSync(directory)) {
    return [];
  }
  return readdirSync(directory)
    .filter((name) => !name.startsWith(".") && statSync(join(directory, name)).isFile())
    .sort();
}

/** Every file under a folder, as absolute paths. */
export function listFilesRecursively(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

export function removeDirectoryIfEmpty(directory: string): void {
  if (existsSync(directory) && readdirSync(directory).length === 0) {
    rmSync(directory, { recursive: true });
  }
}
