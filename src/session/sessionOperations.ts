import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  ROUND_DIRECTORY_PATTERN,
  roundDirectoryName,
  SESSION_PATHS,
  SESSION_SCHEMA_VERSION,
} from "./contract.js";
import { validateSession } from "./readSession.js";
import {
  briefInputSchema,
  type RoundDirection,
  type RoundRecord,
  roundRecordSchema,
  type SessionBrief,
  sessionBriefSchema,
  sessionIdSchema,
} from "./records.js";
import { type ReportedReference, referencesForRound } from "./referenceReport.js";
import { fail, failWithIssues, ok, type Result } from "./result.js";
import { emptyJudgments, markRoundReady, startRound } from "./roundStatus.js";
import {
  listDirectories,
  listFiles,
  readJson,
  removeDirectoryIfEmpty,
  snapshotFile,
  writeJson,
} from "./sessionFiles.js";

// The agent's side of a session: create it, open a round, mark it ready. The agent renders images itself; these
// only move the folder through its states. Every write validates the session afterwards and puts the files back
// if it broke a rule.

// === TYPES ===

/** Where sessions live and what time it is: everything an operation needs from outside. */
export interface StudioContext {
  /** Sessions are at <rootDirectory>/selection/<session>/. */
  rootDirectory: string;
  now: () => Date;
}

export interface OpenedSession {
  session: string;
  path: string;
  created: boolean;
  brief: SessionBrief;
}

export interface StartedRound {
  session: string;
  round: number;
  path: string;
  variants_path: string;
  max_variants: number;
  canvas: SessionBrief["canvas"];
  /** The direction the person sent with the round before this one; null for round 1 or when they chose none. */
  previous_direction: RoundDirection | null;
  /** Every reference in use, each new, changed or unchanged since the round before this one was started. */
  references: ReportedReference[];
  /** The ids of the references the person retired since then: no longer followed. */
  references_retired: string[];
}

export interface ReadiedRound {
  session: string;
  round: number;
  status: "ready";
  variant_count: number;
}

/** A session's brief and round records, as the operations need them. */
export interface SessionState {
  directory: string;
  brief: SessionBrief;
  rounds: RoundRecord[];
}

/** Round folders are two digits. */
const MAX_ROUNDS = 99;

// === PUBLIC API ===

export function sessionDirectoryFor(rootDirectory: string, session: string): string {
  return join(rootDirectory, SESSION_PATHS.root, session);
}

export function roundDirectoryFor(sessionDirectory: string, roundNumber: number): string {
  return join(sessionDirectory, SESSION_PATHS.rounds, roundDirectoryName(roundNumber));
}

export function checkSessionId(session: unknown): Result<string> {
  const parsed = sessionIdSchema.safeParse(session);
  return parsed.success
    ? ok(parsed.data)
    : fail(
        "INVALID_ARGUMENT",
        "Use a short lowercase session name with letters, digits, hyphens or underscores, e.g. launch-poster.",
      );
}

/** Creates <root>/selection/<session>/brief.json. The same brief again changes nothing; a different brief is an error. */
export function ensureSession(
  context: StudioContext,
  session: string,
  briefInput: unknown,
): Result<OpenedSession> {
  const parsed = briefInputSchema.safeParse(briefInput);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join(".") || "brief"}: ${issue.message}`,
    );
    return fail(
      "STUDIO_SCHEMA_INVALID",
      `The brief is invalid: ${problems.join("; ")}. Supply title, direction, required_copy and canvas { width_px, height_px }.`,
    );
  }
  const directory = sessionDirectoryFor(context.rootDirectory, session);
  const briefPath = join(directory, SESSION_PATHS.brief);
  if (existsSync(briefPath)) {
    const existing = sessionBriefSchema.safeParse(readJson(briefPath));
    if (!existing.success) {
      return fail(
        "STUDIO_BRIEF_CONFLICT",
        `${briefPath} is not a valid brief; fix or remove it, or use a new session name.`,
      );
    }
    if (!isSameBrief(existing.data, parsed.data)) {
      return fail(
        "STUDIO_BRIEF_CONFLICT",
        `Session ${session} already has a different brief. Use a new session name for a new brief, or call open_session with only the session name to reopen this one.`,
      );
    }
    return ok({ session, path: directory, created: false, brief: existing.data });
  }
  const brief: SessionBrief = {
    schema_version: SESSION_SCHEMA_VERSION,
    ...parsed.data,
    created_at: context.now().toISOString(),
  };
  mkdirSync(directory, { recursive: true });
  writeJson(briefPath, brief);
  const issues = validateSession(directory);
  if (issues.length > 0) {
    rmSync(briefPath);
    removeDirectoryIfEmpty(directory);
    return failWithIssues("STUDIO_SCHEMA_INVALID", "The session could not be created", issues);
  }
  return ok({ session, path: directory, created: true, brief });
}

/** Reopens a session that already exists, for a call that brings no brief. */
export function reopenSession(context: StudioContext, session: string): Result<OpenedSession> {
  const found = loadSessionState(context, session);
  if (!found.ok) {
    return found;
  }
  return ok({ session, path: found.value.directory, created: false, brief: found.value.brief });
}

/** Creates the next round folder in `rendering`. The previous round must be judged. */
export function startNextRound(context: StudioContext, session: string): Result<StartedRound> {
  const found = loadSessionState(context, session);
  if (!found.ok) {
    return found;
  }
  const { directory, brief, rounds } = found.value;
  const latest = rounds.at(-1);
  if (latest && latest.status !== "judged") {
    const next =
      latest.status === "rendering"
        ? "Add its variants and finish it with ready_round."
        : "The person is still judging it: call get_feedback and wait for them to send it.";
    return fail("STUDIO_ROUND_OPEN", `Round ${latest.number} is ${latest.status}, not judged. ${next}`);
  }
  const number = (latest?.number ?? 0) + 1;
  if (number > MAX_ROUNDS) {
    return fail(
      "STUDIO_ROUND_LIMIT",
      `Session ${session} has reached ${MAX_ROUNDS} rounds, the most a session holds. Open a new session to continue, with the chosen variant as a reference.`,
    );
  }
  const roundDirectory = roundDirectoryFor(directory, number);
  const variantsDirectory = join(roundDirectory, SESSION_PATHS.variants);
  mkdirSync(variantsDirectory, { recursive: true });
  const round = startRound({ number, brief, at: context.now().toISOString() });
  writeJson(join(roundDirectory, SESSION_PATHS.roundFile), round);
  return ok({
    session,
    round: number,
    path: roundDirectory,
    variants_path: variantsDirectory,
    max_variants: round.max_variants,
    canvas: brief.canvas,
    previous_direction: latest?.next_direction ?? null,
    ...referencesForRound(directory, latest?.created_at ?? null),
  });
}

/** rendering → ready: counts variants, checks the whole session, writes round.json and an empty judgments.json. */
export function readyRound(context: StudioContext, session: string, summary: string): Result<ReadiedRound> {
  if (summary.trim() === "") {
    return fail(
      "STUDIO_ROUND_SUMMARY",
      "Supply a summary: what changed since the last round, why, and why this many variants.",
    );
  }
  const found = loadSessionState(context, session);
  if (!found.ok) {
    return found;
  }
  const latest = found.value.rounds.at(-1);
  if (!latest) {
    return fail("STUDIO_ROUND_MISSING", `Session ${session} has no rounds; call start_round first.`);
  }
  const roundDirectory = roundDirectoryFor(found.value.directory, latest.number);
  const variantCount = countVariantRecords(join(roundDirectory, SESSION_PATHS.variants));
  const ready = markRoundReady(latest, { variantCount, summary, at: context.now().toISOString() });
  if (!ready.ok) {
    return ready;
  }
  const roundPath = join(roundDirectory, SESSION_PATHS.roundFile);
  const judgmentsPath = join(roundDirectory, SESSION_PATHS.judgmentsFile);
  const restoreRound = snapshotFile(roundPath);
  const restoreJudgments = snapshotFile(judgmentsPath);
  writeJson(roundPath, ready.value);
  writeJson(judgmentsPath, emptyJudgments(latest.number));
  const issues = validateSession(found.value.directory);
  if (issues.length > 0) {
    restoreRound();
    restoreJudgments();
    return failWithIssues("STUDIO_ROUND_INVALID", `Round ${latest.number} is not ready`, issues);
  }
  return ok({ session, round: latest.number, status: "ready", variant_count: variantCount });
}

/** The brief and every round record, or an error naming the file that is missing or damaged. */
export function loadSessionState(context: StudioContext, session: string): Result<SessionState> {
  const directory = sessionDirectoryFor(context.rootDirectory, session);
  const briefPath = join(directory, SESSION_PATHS.brief);
  if (!existsSync(briefPath)) {
    return fail(
      "STUDIO_BRIEF_MISSING",
      `No session ${session} under ${join(context.rootDirectory, SESSION_PATHS.root)}. Create it with open_session and a brief, or call list_sessions to see what exists.`,
    );
  }
  const brief = sessionBriefSchema.safeParse(readJson(briefPath));
  if (!brief.success) {
    return failWithIssues(
      "STUDIO_SCHEMA_INVALID",
      `Session ${session} has a damaged brief`,
      validateSession(directory),
    );
  }
  const rounds: RoundRecord[] = [];
  for (const name of listRoundDirectories(directory)) {
    const round = roundRecordSchema.safeParse(
      readJson(join(directory, SESSION_PATHS.rounds, name, SESSION_PATHS.roundFile)),
    );
    if (!round.success) {
      return failWithIssues(
        "STUDIO_ROUND_MISSING",
        `rounds/${name}/round.json is missing or damaged`,
        validateSession(directory),
      );
    }
    rounds.push(round.data);
  }
  return ok({ directory, brief: brief.data, rounds });
}

/** Round folder names in order: 01, 02 … */
export function listRoundDirectories(sessionDirectory: string): string[] {
  return listDirectories(join(sessionDirectory, SESSION_PATHS.rounds)).filter((name) =>
    ROUND_DIRECTORY_PATTERN.test(name),
  );
}

export function countVariantRecords(variantsDirectory: string): number {
  return listFiles(variantsDirectory).filter((name) => name.endsWith(".json")).length;
}

// === PRIVATE HELPERS ===

function isSameBrief(existing: SessionBrief, requested: unknown): boolean {
  const { created_at: _createdAt, schema_version: _schemaVersion, ...stored } = existing;
  return stableJson(stored) === stableJson(requested);
}

/** JSON with object keys sorted, so two briefs compare equal whatever order their fields came in. */
function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, nested: unknown) =>
    nested && typeof nested === "object" && !Array.isArray(nested)
      ? Object.fromEntries(Object.entries(nested).sort(([first], [second]) => first.localeCompare(second)))
      : nested,
  );
}
