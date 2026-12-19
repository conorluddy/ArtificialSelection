// === TYPES ===

/** Expected failures travel as values. Exceptions are for bugs and the truly unrecoverable. */
export type Result<T, E = StudioError> = { ok: true; value: T } | { ok: false; error: E };

/** Machine-readable failure: what went wrong, in words a person can act on, and whether retrying may help. */
export interface StudioError {
  code: StudioErrorCode;
  message: string;
  retryable: boolean;
}

export type StudioErrorCode =
  | "not-found"
  | "invalid-input"
  /** The round was sent to the agent; its judgments no longer change. */
  | "locked"
  /** The studio server could not be reached. */
  | "server-unavailable"
  /** The studio server answered with an error; the message is its own. */
  | "server-failed";

// === PUBLIC API ===

export function succeed<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function fail(code: StudioErrorCode, message: string, retryable = false): Result<never> {
  return { ok: false, error: { code, message, retryable } };
}
