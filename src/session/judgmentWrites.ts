import { join } from "node:path";
import { removeUncitedAttachments } from "./attachments.js";
import { SESSION_PATHS } from "./contract.js";
import { describeRound, type RoundDescription } from "./describeSession.js";
import { validateSession } from "./readSession.js";
import {
  type JudgmentsRecord,
  judgmentsRecordSchema,
  type RoundDirection,
  type RoundRecord,
} from "./records.js";
import { fail, failWithIssues, ok, type Result } from "./result.js";
import { emptyJudgments, ensureJudgmentsEditable, lockJudgments, markRoundJudged } from "./roundStatus.js";
import { readJson, snapshotFile, writeJson } from "./sessionFiles.js";

// The person's side of a round, written by the review page: save judgments while the round is ready, then send
// the round, which locks them. These are the only writers of judgments.json.

// === TYPES ===

/** One round of one session, already found on disk by the caller. */
export interface RoundLocation {
  sessionDirectory: string;
  roundDirectory: string;
  round: RoundRecord;
}

// === PUBLIC API ===

/** Replaces the round's judgments. Refused unless the round is ready and the document is valid for this session. */
export function putJudgments(location: RoundLocation, body: unknown): Result<JudgmentsRecord> {
  const { round, roundDirectory, sessionDirectory } = location;
  const editable = ensureJudgmentsEditable(round);
  if (!editable.ok) {
    return editable;
  }
  const parsed = judgmentsRecordSchema.safeParse(body);
  if (!parsed.success) {
    const [first] = parsed.error.issues;
    return fail(
      "STUDIO_SCHEMA_INVALID",
      `Judgments rejected: ${first?.path.join("/") ?? ""} ${first?.message ?? "invalid"}`,
    );
  }
  if (parsed.data.round !== round.number) {
    return fail("STUDIO_JUDGMENTS_ROUND", `judgments.round must be ${round.number}.`);
  }
  if (parsed.data.locked) {
    return fail(
      "STUDIO_JUDGMENTS_LOCK",
      "Judgments stay unlocked until the round is judged; send locked: false.",
    );
  }
  const path = join(roundDirectory, SESSION_PATHS.judgmentsFile);
  const restore = snapshotFile(path);
  writeJson(path, parsed.data);
  const issues = validateSession(sessionDirectory);
  if (issues.length > 0) {
    restore();
    return failWithIssues(issues[0]?.code ?? "STUDIO_SCHEMA_INVALID", "Judgments rejected", issues);
  }
  return ok(parsed.data);
}

/**
 * ready → judged: the person sent the round to the agent. Locks the judgments and removes the attached images
 * that no judgment cites; an optional note covers the round, and an optional direction says how widely the next
 * round explores.
 */
export function judgeRound(
  location: RoundLocation,
  sent: { personNote: string | null; direction: RoundDirection | null },
  at: Date,
): Result<RoundDescription> {
  const { round, roundDirectory, sessionDirectory } = location;
  const note = sent.personNote && sent.personNote.trim() !== "" ? sent.personNote : null;
  const judged = markRoundJudged(round, {
    personNote: note,
    direction: sent.direction,
    at: at.toISOString(),
  });
  if (!judged.ok) {
    return judged;
  }
  const roundPath = join(roundDirectory, SESSION_PATHS.roundFile);
  const judgmentsPath = join(roundDirectory, SESSION_PATHS.judgmentsFile);
  const restoreJudgments = snapshotFile(judgmentsPath);
  const restoreRound = snapshotFile(roundPath);
  const current = judgmentsRecordSchema.safeParse(readJson(judgmentsPath));
  const locked = lockJudgments(current.success ? current.data : emptyJudgments(round.number));
  writeJson(judgmentsPath, locked);
  writeJson(roundPath, judged.value);
  const issues = validateSession(sessionDirectory);
  if (issues.length > 0) {
    restoreRound();
    restoreJudgments();
    return failWithIssues(issues[0]?.code ?? "STUDIO_SCHEMA_INVALID", "Round not sent", issues);
  }
  // Only once the round is certainly sent: a refused send must leave every upload where it was. The round is
  // sent whether or not this tidying works, and a file left behind breaks no rule.
  try {
    removeUncitedAttachments(roundDirectory, locked);
  } catch {
    // Nothing to report: the send succeeded.
  }
  return ok(describeRound(roundDirectory, judged.value));
}
