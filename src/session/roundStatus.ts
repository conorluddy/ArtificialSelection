import { DEFAULT_MAX_VARIANTS, SESSION_SCHEMA_VERSION } from "./contract.js";
import type {
  JudgedRound,
  JudgmentsRecord,
  ReadyRound,
  RenderingRound,
  RoundDirection,
  RoundRecord,
  SessionBrief,
} from "./records.js";

// Round lifecycle: rendering → ready → judged, never backwards. Each helper returns a new record or an
// actionable error; none mutates its input, so callers write the result only when it is ok.

// === TYPES ===

export type SessionResult<T> = { ok: true; value: T } | { ok: false; error: SessionError };

export interface SessionError {
  code: SessionErrorCode;
  message: string;
  retryable: boolean;
}

export type SessionErrorCode =
  | "STUDIO_ROUND_TRANSITION"
  | "STUDIO_ROUND_LIMIT"
  | "STUDIO_ROUND_SUMMARY"
  | "STUDIO_JUDGMENTS_LOCKED";

// === PUBLIC API ===

/** The brief's per-round limit, or the default of 12 when it sets none. */
export function maxVariantsFor(brief: SessionBrief): number {
  return brief.max_variants ?? DEFAULT_MAX_VARIANTS;
}

/** A new round in `rendering`, carrying the brief's limit at the time it starts. */
export function startRound(input: { number: number; brief: SessionBrief; at: string }): RenderingRound {
  return {
    schema_version: SESSION_SCHEMA_VERSION,
    number: input.number,
    status: "rendering",
    max_variants: maxVariantsFor(input.brief),
    variant_count: 0,
    summary: null,
    created_at: input.at,
  };
}

/** rendering → ready. Needs at least one variant, no more than the round's limit, and a summary of what changed and why. */
export function markRoundReady(
  round: RoundRecord,
  input: { variantCount: number; summary: string; at: string },
): SessionResult<ReadyRound> {
  if (round.status !== "rendering") {
    return illegalMove(round, "ready");
  }
  if (
    !Number.isInteger(input.variantCount) ||
    input.variantCount < 1 ||
    input.variantCount > round.max_variants
  ) {
    return failure(
      "STUDIO_ROUND_LIMIT",
      `Round ${round.number} has ${input.variantCount} variants; expected 1 to ${round.max_variants}. Render at least one, or remove extras before marking it ready.`,
    );
  }
  if (input.summary.trim() === "") {
    return failure(
      "STUDIO_ROUND_SUMMARY",
      `Round ${round.number} has no summary. Write what changed since the last round and why, then mark it ready.`,
    );
  }
  const { summary: _unused, ...base } = round;
  return {
    ok: true,
    value: {
      ...base,
      status: "ready",
      variant_count: input.variantCount,
      summary: input.summary,
      ready_at: input.at,
    },
  };
}

/**
 * ready → judged: the person sent the round to the agent. An optional note covers the whole round, and an
 * optional direction says how widely the next round explores.
 */
export function markRoundJudged(
  round: RoundRecord,
  input: { personNote: string | null; direction: RoundDirection | null; at: string },
): SessionResult<JudgedRound> {
  if (round.status !== "ready") {
    return illegalMove(round, "judged");
  }
  return {
    ok: true,
    value: {
      ...round,
      // The record now has the shape of this version, whichever version the round was started under.
      schema_version: SESSION_SCHEMA_VERSION,
      status: "judged",
      judged_at: input.at,
      person_note: input.personNote,
      next_direction: input.direction,
    },
  };
}

/** Judgments can be written only while the round is ready; rendering rounds are incomplete and judged rounds are locked. */
export function ensureJudgmentsEditable(round: RoundRecord): SessionResult<RoundRecord> {
  if (round.status === "ready") {
    return { ok: true, value: round };
  }
  const reason =
    round.status === "judged"
      ? "is judged, so its judgments are locked; add new ones to the next round"
      : "is still rendering; wait until the agent marks it ready";
  return failure("STUDIO_JUDGMENTS_LOCKED", `Round ${round.number} ${reason}.`);
}

/** The judgments file as it must be once the round is judged. Locking twice is a no-op. */
export function lockJudgments(judgments: JudgmentsRecord): JudgmentsRecord {
  return judgments.locked ? judgments : { ...judgments, locked: true };
}

/** An empty, unlocked judgments file for a round. */
export function emptyJudgments(roundNumber: number): JudgmentsRecord {
  return {
    schema_version: SESSION_SCHEMA_VERSION,
    round: roundNumber,
    locked: false,
    regions: [],
    judgments: [],
    flags: [],
  };
}

// === PRIVATE HELPERS ===

const NEXT_STATUS = { rendering: "ready", ready: "judged", judged: null } as const;

function illegalMove(round: RoundRecord, target: "ready" | "judged"): SessionResult<never> {
  const next = NEXT_STATUS[round.status];
  const allowed = next
    ? `The only move from ${round.status} is to ${next}.`
    : "A judged round is final; start the next round instead.";
  return failure(
    "STUDIO_ROUND_TRANSITION",
    `Round ${round.number} cannot move from ${round.status} to ${target}. ${allowed}`,
  );
}

function failure(code: SessionErrorCode, message: string): SessionResult<never> {
  return { ok: false, error: { code, message, retryable: false } };
}
