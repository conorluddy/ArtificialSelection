import { basename, join } from "node:path";
import { DEFAULT_CATEGORIES, SESSION_ID_PATTERN, SESSION_PATHS } from "./contract.js";
import { validateSession } from "./readSession.js";
import {
  type CategoriesRecord,
  categoriesRecordSchema,
  type JudgmentsRecord,
  judgmentsRecordSchema,
  type ReferenceManifest,
  type RoundRecord,
  type RoundStatus,
  referenceManifestSchema,
  roundRecordSchema,
  type SessionBrief,
  sessionBriefSchema,
  type VariantRecord,
} from "./records.js";
import type { SessionIssue } from "./session.types.js";
import { listDirectories, readJson } from "./sessionFiles.js";
import { listRoundDirectories } from "./sessionOperations.js";
import { readVariantRecords } from "./variants.js";

// Read-only views of sessions for the review page and for list_sessions. A document that fails its schema is
// left out (null, or skipped in a list) and reported in `issues`, so a damaged folder never reaches a screen as
// data of the wrong shape.

// === TYPES ===

export interface SessionSummary {
  session: string;
  title: string;
  rounds: number;
  /** The folder name of the latest round, e.g. "02". */
  latest_round: string | null;
  latest_round_status: RoundStatus | null;
  /** The newest timestamp in the brief or any round. */
  updated_at: string;
}

export interface SessionDescription {
  session: string;
  brief: SessionBrief | null;
  references: ReferenceManifest | null;
  /** Null when the folder has no categories.json (the default list applies) or the file is damaged. */
  categories: CategoriesRecord | null;
  rounds: RoundRecord[];
  /** Everything wrong with the folder; empty when it is valid. */
  issues: SessionIssue[];
}

/** A category as the agent is shown it. */
export interface CategoryGuidance {
  id: string;
  name: string;
  guidance: string;
}

export interface RoundDescription {
  round: RoundRecord;
  variants: VariantRecord[];
  judgments: JudgmentsRecord | null;
}

// === PUBLIC API ===

/** Every session with a readable brief, newest activity first. */
export function listSessions(rootDirectory: string): SessionSummary[] {
  const sessionsDirectory = join(rootDirectory, SESSION_PATHS.root);
  const summaries = listDirectories(sessionsDirectory).flatMap((session) => {
    const directory = join(sessionsDirectory, session);
    const brief = sessionBriefSchema.safeParse(readJson(join(directory, SESSION_PATHS.brief)));
    if (!SESSION_ID_PATTERN.test(session) || !brief.success) {
      return [];
    }
    const rounds = readRounds(directory);
    const latest = rounds.at(-1);
    const timestamps = [brief.data.created_at, ...rounds.flatMap(({ round }) => roundTimestamps(round))];
    return [
      {
        session,
        title: brief.data.title,
        rounds: rounds.length,
        latest_round: latest?.name ?? null,
        latest_round_status: latest?.round.status ?? null,
        updated_at: timestamps.sort().at(-1) ?? brief.data.created_at,
      },
    ];
  });
  return summaries.sort(
    (first, second) =>
      second.updated_at.localeCompare(first.updated_at) || first.session.localeCompare(second.session),
  );
}

export function describeSession(sessionDirectory: string): SessionDescription {
  const brief = sessionBriefSchema.safeParse(readJson(join(sessionDirectory, SESSION_PATHS.brief)));
  const references = referenceManifestSchema.safeParse(
    readJson(join(sessionDirectory, SESSION_PATHS.referenceManifest)),
  );
  return {
    session: basename(sessionDirectory),
    brief: brief.success ? brief.data : null,
    references: references.success ? references.data : null,
    categories: readCategories(sessionDirectory),
    rounds: readRounds(sessionDirectory).map(({ round }) => round),
    issues: validateSession(sessionDirectory),
  };
}

/** The session's categories.json, or null when it is absent or damaged. */
export function readCategories(sessionDirectory: string): CategoriesRecord | null {
  const categories = categoriesRecordSchema.safeParse(
    readJson(join(sessionDirectory, SESSION_PATHS.categories)),
  );
  return categories.success ? categories.data : null;
}

/** What the person judges with, for the agent: unarchived, in the person's order; the defaults when there is no list. */
export function activeCategories(record: CategoriesRecord | null): CategoryGuidance[] {
  const categories = record ? record.categories.filter((category) => !category.archived) : DEFAULT_CATEGORIES;
  return categories.map(({ id, name, guidance }) => ({ id, name, guidance }));
}

export function describeRound(roundDirectory: string, round: RoundRecord): RoundDescription {
  const judgments = judgmentsRecordSchema.safeParse(
    readJson(join(roundDirectory, SESSION_PATHS.judgmentsFile)),
  );
  return {
    round,
    variants: readVariantRecords(join(roundDirectory, SESSION_PATHS.variants)),
    judgments: judgments.success ? judgments.data : null,
  };
}

// === PRIVATE HELPERS ===

function readRounds(sessionDirectory: string): { name: string; round: RoundRecord }[] {
  return listRoundDirectories(sessionDirectory).flatMap((name) => {
    const round = roundRecordSchema.safeParse(
      readJson(join(sessionDirectory, SESSION_PATHS.rounds, name, SESSION_PATHS.roundFile)),
    );
    return round.success ? [{ name, round: round.data }] : [];
  });
}

function roundTimestamps(round: RoundRecord): string[] {
  return Object.entries(round).flatMap(([key, value]) =>
    key.endsWith("_at") && typeof value === "string" ? [value] : [],
  );
}
