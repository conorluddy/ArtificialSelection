import { existsSync, readFileSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import type * as z from "zod";
import { ROUND_DIRECTORY_PATTERN, SESSION_PATHS } from "./contract.js";
import {
  categoriesRecordSchema,
  judgmentsRecordSchema,
  referenceManifestSchema,
  roundRecordSchema,
  sessionBriefSchema,
  variantRecordSchema,
} from "./records.js";
import type { LoadedRound, LoadedSession, SessionIssue } from "./session.types.js";
import { checkSession } from "./sessionCheck.js";
import { listDirectories, listFiles, listFilesRecursively, sha256OfUnchangedFile } from "./sessionFiles.js";

// Reads one <root>/selection/<session>/ folder from disk. Each JSON file is checked against its schema; the
// cross-file rules are in sessionCheck.ts. Nothing here writes.

// === PUBLIC API ===

/** Every problem with a session folder: schema, missing files and cross-file rules. Empty means valid. */
export function validateSession(sessionDirectory: string): SessionIssue[] {
  return readSession(sessionDirectory).issues;
}

/** Loads a session with its problems. Documents that failed their schema are absent from `session`. */
export function readSession(sessionDirectory: string): { session: LoadedSession; issues: SessionIssue[] } {
  try {
    return readSessionFolder(sessionDirectory);
  } catch (error) {
    // A folder in a state nothing here anticipated (a file where a folder belongs, a file that cannot be read)
    // is still a problem to report, not a crash.
    const empty = {
      id: basename(sessionDirectory),
      brief: undefined,
      references: undefined,
      categories: undefined,
      referenceFiles: new Map(),
      rounds: [],
    };
    const message = `The session folder could not be read: ${error instanceof Error ? error.message : error}`;
    const suggestion =
      "Check that the path named is a readable file or folder of the kind the session layout expects.";
    return {
      session: empty,
      issues: [
        { code: "STUDIO_SESSION_UNREADABLE", message, retryable: false, file: "", path: "", suggestion },
      ],
    };
  }
}

// === PRIVATE HELPERS ===

function readSessionFolder(sessionDirectory: string): { session: LoadedSession; issues: SessionIssue[] } {
  const issues: SessionIssue[] = [];
  const read = <Schema extends z.ZodType>(file: string, schema: Schema) =>
    readDocument(sessionDirectory, file, schema, issues);
  if (!existsSync(join(sessionDirectory, SESSION_PATHS.brief))) {
    issues.push(
      missing(
        "STUDIO_BRIEF_MISSING",
        SESSION_PATHS.brief,
        "Every session needs brief.json; create the session with open_session.",
      ),
    );
  }
  const roundDirectories = listDirectories(join(sessionDirectory, SESSION_PATHS.rounds));
  for (const name of roundDirectories.filter((candidate) => !ROUND_DIRECTORY_PATTERN.test(candidate))) {
    issues.push(
      missing(
        "STUDIO_ROUND_SEQUENCE",
        `${SESSION_PATHS.rounds}/${name}`,
        "Round folders are two digits: 01, 02 …; move or remove this folder.",
      ),
    );
  }
  const session: LoadedSession = {
    id: basename(sessionDirectory),
    brief: read(SESSION_PATHS.brief, sessionBriefSchema),
    references: read(SESSION_PATHS.referenceManifest, referenceManifestSchema),
    categories: read(SESSION_PATHS.categories, categoriesRecordSchema),
    referenceFiles: hashFiles(join(sessionDirectory, SESSION_PATHS.references)),
    rounds: roundDirectories
      .filter((name) => ROUND_DIRECTORY_PATTERN.test(name))
      .map((name) => readRound(sessionDirectory, name, issues)),
  };
  return { session, issues: [...issues, ...checkSession(session)] };
}

function readRound(sessionDirectory: string, name: string, issues: SessionIssue[]): LoadedRound {
  const roundPath = `${SESSION_PATHS.rounds}/${name}`;
  const roundDirectory = join(sessionDirectory, SESSION_PATHS.rounds, name);
  const read = <Schema extends z.ZodType>(file: string, schema: Schema) =>
    readDocument(sessionDirectory, `${roundPath}/${file}`, schema, issues);
  if (!existsSync(join(roundDirectory, SESSION_PATHS.roundFile))) {
    issues.push(
      missing(
        "STUDIO_ROUND_MISSING",
        `${roundPath}/${SESSION_PATHS.roundFile}`,
        "Create rounds with start_round, which writes round.json.",
      ),
    );
  }
  const variantFiles = listFiles(join(roundDirectory, SESSION_PATHS.variants)).filter((file) =>
    file.endsWith(".json"),
  );
  return {
    directory: name,
    round: read(SESSION_PATHS.roundFile, roundRecordSchema),
    variants: variantFiles.map((file) => ({
      fileId: file.slice(0, -".json".length),
      variant: read(`${SESSION_PATHS.variants}/${file}`, variantRecordSchema),
    })),
    judgments: read(SESSION_PATHS.judgmentsFile, judgmentsRecordSchema),
    files: new Set(
      listFilesRecursively(roundDirectory).map((path) => relative(roundDirectory, path).split(sep).join("/")),
    ),
    attachmentFiles: hashFiles(join(roundDirectory, SESSION_PATHS.attachments)),
  };
}

/** Parses and schema-checks one file. A missing file is undefined without an issue; the caller decides if it is required. */
function readDocument<Schema extends z.ZodType>(
  sessionDirectory: string,
  file: string,
  schema: Schema,
  issues: SessionIssue[],
): z.infer<Schema> | undefined {
  const path = join(sessionDirectory, file);
  if (!existsSync(path)) {
    return undefined;
  }
  let document: unknown;
  try {
    document = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    issues.push(
      schemaIssue(file, "", `The file is not valid JSON: ${error instanceof Error ? error.message : error}`),
    );
    return undefined;
  }
  const parsed = schema.safeParse(document);
  if (parsed.success) {
    return parsed.data;
  }
  for (const problem of parsed.error.issues) {
    issues.push(
      schemaIssue(file, problem.path.map((segment) => `/${String(segment)}`).join(""), problem.message),
    );
  }
  return undefined;
}

/** Each file directly inside a folder, by name, with its sha256. */
function hashFiles(directory: string): Map<string, string> {
  const hashes = new Map<string, string>();
  for (const name of listFiles(directory)) {
    hashes.set(name, sha256OfUnchangedFile(join(directory, name)));
  }
  return hashes;
}

function schemaIssue(file: string, path: string, message: string): SessionIssue {
  return {
    code: "STUDIO_SCHEMA_INVALID",
    message,
    retryable: false,
    file,
    path,
    suggestion: "Fix the field to match the session contract, or restore the file from version control.",
  };
}

function missing(code: SessionIssue["code"], file: string, suggestion: string): SessionIssue {
  return { code, message: `${file} is missing or misplaced.`, retryable: false, file, path: "", suggestion };
}
