import type { SessionIssue } from "./session.types.js";

// Expected failures are values, not exceptions. Every error says what to do next.

export interface StudioError {
  code: string;
  message: string;
  retryable: boolean;
  /** The session problems behind the error, when validation refused a write. */
  issues?: SessionIssue[];
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: StudioError };

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function fail(code: string, message: string, retryable = false): Result<never> {
  return { ok: false, error: { code, message, retryable } };
}

/** One error for a write that validation refused, naming the first few problems and carrying all of them. */
export function failWithIssues(code: string, headline: string, issues: SessionIssue[]): Result<never> {
  const shown = issues
    .slice(0, 5)
    .map((issue) => {
      const where = `${issue.file}${issue.path}`;
      return `${where ? `${where}: ` : ""}${issue.message}${issue.suggestion ? ` (${issue.suggestion})` : ""}`;
    })
    .join("; ");
  const count = `${issues.length} problem${issues.length === 1 ? "" : "s"}`;
  return { ok: false, error: { code, message: `${headline}: ${count}. ${shown}`, retryable: false, issues } };
}
