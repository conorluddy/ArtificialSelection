import { watch } from "node:fs";
import { join } from "node:path";
import { SESSION_PATHS } from "./contract.js";
import {
  type AttachmentRecord,
  type FlagRecord,
  type JudgmentRecord,
  type JudgmentsRecord,
  judgmentsRecordSchema,
  type RoundDirection,
} from "./records.js";
import { type ChangedReference, referencesChangedSince } from "./referenceReport.js";
import { fail, ok, type Result } from "./result.js";
import { readJson } from "./sessionFiles.js";
import {
  loadSessionState,
  roundDirectoryFor,
  type StudioContext,
  sessionDirectoryFor,
} from "./sessionOperations.js";

// The person's verdict on the latest round, for the agent. A round the person has not sent yet is `pending`,
// which is an ordinary answer, not an error: the agent asks again.

// === TYPES ===

/** An image the person attached to a note, with where the agent can open it. */
export interface FeedbackAttachment extends AttachmentRecord {
  /** Absolute path of the image. */
  path: string;
}

/** A judgment as the agent receives it. `attachments` is absent when the person attached no image. */
export type FeedbackJudgment = Omit<JudgmentRecord, "attachments"> & { attachments?: FeedbackAttachment[] };

export interface JudgedFeedback {
  status: "judged";
  session: string;
  round: number;
  /** The agent's own summary of the round, for context. */
  summary: string;
  /** The person's note on the whole round. */
  person_note: string | null;
  /** How widely the person asked the next round to explore; null when they chose nothing. */
  next_direction: RoundDirection | null;
  judged_at: string;
  /** The regions the person marked and their judgments on them. */
  judgments: Omit<JudgmentsRecord, "flags" | "judgments"> & { judgments: FeedbackJudgment[] };
  /** The person's verdict on whole variants: pick or reject. A variant not listed has no flag. */
  flags: FlagRecord[];
  /** The references the person added, changed or retired since this round was started. */
  references_changed: ChangedReference[];
}

export interface PendingFeedback {
  status: "pending";
  session: string;
  round: number;
  waited_seconds: number;
}

export type Feedback = JudgedFeedback | PendingFeedback;

export interface WaitOptions {
  waitSeconds: number;
  /** Aborts the wait early, e.g. when the caller cancels the request. */
  signal?: AbortSignal;
  /** Called about once a second while waiting, with the seconds waited so far. */
  onWaiting?: (waitedSeconds: number) => void;
}

const POLL_INTERVAL_MS = 500;

// === PUBLIC API ===

/** The latest round's feedback right now: judged with its judgments, or pending. */
export function readFeedback(context: StudioContext, session: string): Result<Feedback> {
  const found = loadSessionState(context, session);
  if (!found.ok) {
    return found;
  }
  const latest = found.value.rounds.at(-1);
  if (!latest) {
    return fail("STUDIO_ROUND_MISSING", `Session ${session} has no rounds yet; call start_round.`);
  }
  if (latest.status === "rendering") {
    return fail(
      "STUDIO_ROUND_OPEN",
      `Round ${latest.number} is still rendering, so the person cannot judge it. Finish it with ready_round, then ask for feedback.`,
    );
  }
  if (latest.status === "ready") {
    return ok({ status: "pending", session, round: latest.number, waited_seconds: 0 });
  }
  const roundDirectory = roundDirectoryFor(found.value.directory, latest.number);
  const judgmentsPath = join(roundDirectory, SESSION_PATHS.judgmentsFile);
  const judgments = judgmentsRecordSchema.safeParse(readJson(judgmentsPath));
  if (!judgments.success) {
    return fail(
      "STUDIO_JUDGMENTS_MISSING",
      `Round ${latest.number} is judged but ${judgmentsPath} is missing or damaged. Restore it from version control; do not guess the judgments.`,
    );
  }
  const { flags = [], ...regionJudgments } = judgments.data;
  return ok({
    status: "judged",
    session,
    round: latest.number,
    summary: latest.summary,
    person_note: latest.person_note,
    next_direction: latest.next_direction ?? null,
    judged_at: latest.judged_at,
    judgments: {
      ...regionJudgments,
      judgments: regionJudgments.judgments.map((judgment) => withAttachmentPaths(judgment, roundDirectory)),
    },
    flags,
    references_changed: referencesChangedSince(found.value.directory, latest.created_at),
  });
}

/** Like readFeedback, but while the round is pending it waits up to `waitSeconds` for the person to send it. */
export async function waitForFeedback(
  context: StudioContext,
  session: string,
  options: WaitOptions,
): Promise<Result<Feedback>> {
  const startedAtMs = Date.now();
  const deadlineMs = startedAtMs + options.waitSeconds * 1000;
  const roundsDirectory = join(sessionDirectoryFor(context.rootDirectory, session), SESSION_PATHS.rounds);
  let lastReportedSeconds = 0;
  for (;;) {
    const current = readFeedback(context, session);
    if (!current.ok || current.value.status === "judged") {
      return current;
    }
    const waitedSeconds = Math.floor((Date.now() - startedAtMs) / 1000);
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs <= 0 || options.signal?.aborted) {
      return ok({ ...current.value, waited_seconds: waitedSeconds });
    }
    if (waitedSeconds > lastReportedSeconds) {
      lastReportedSeconds = waitedSeconds;
      options.onWaiting?.(waitedSeconds);
    }
    await waitForChange(roundsDirectory, Math.min(POLL_INTERVAL_MS, remainingMs), options.signal);
  }
}

// === PRIVATE HELPERS ===

function withAttachmentPaths(judgment: JudgmentRecord, roundDirectory: string): FeedbackJudgment {
  const { attachments, ...rest } = judgment;
  if (!attachments || attachments.length === 0) {
    return rest;
  }
  return {
    ...rest,
    attachments: attachments.map((attachment) => ({
      ...attachment,
      path: join(roundDirectory, SESSION_PATHS.attachments, attachment.file),
    })),
  };
}

/** Resolves on a folder change, an abort, or after `ms`, whichever is first; the poll covers platforms where watching is unreliable. */
function waitForChange(directory: string, ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((done) => {
    let watcher: ReturnType<typeof watch> | undefined;
    const finish = () => {
      clearTimeout(timer);
      watcher?.close();
      signal?.removeEventListener("abort", finish);
      done();
    };
    const timer = setTimeout(finish, ms);
    signal?.addEventListener("abort", finish, { once: true });
    try {
      watcher = watch(directory, { recursive: true }, finish);
    } catch {
      // Polling alone is enough.
    }
  });
}
