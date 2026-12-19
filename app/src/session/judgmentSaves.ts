import type { JudgmentsRecord } from "@session/records";
import type { Result, StudioError } from "../domain/result";

// Writes each round's judgments.json to the server shortly after the person changes it. Edits apply on screen at
// once; this sends the latest whole file per round, one request at a time, and keeps a failure visible until a
// retry succeeds.

// === TYPES ===

export type SaveState =
  | { status: "idle" }
  | { status: "saving" }
  | { status: "saved" }
  | { status: "failed"; error: StudioError };

export interface JudgmentSaves {
  /** Queues the round's current judgments for saving. */
  schedule(directory: string): void;
  /** Sends everything queued now and resolves once nothing is waiting; fails with the first error. */
  flush(): Promise<Result<void>>;
  /** True while the round has edits the server has not confirmed: a refresh must not replace them. */
  hasUnsaved(directory: string): boolean;
  current(): SaveState;
  subscribe(listener: () => void): () => void;
}

export interface JudgmentSavesOptions {
  read(directory: string): JudgmentsRecord;
  put(directory: string, judgments: JudgmentsRecord): Promise<Result<unknown>>;
  delayMs?: number;
}

// === PUBLIC API ===

export const SAVE_DELAY_MS = 400;

export function createJudgmentSaves({
  read,
  put,
  delayMs = SAVE_DELAY_MS,
}: JudgmentSavesOptions): JudgmentSaves {
  const dirty = new Set<string>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const inFlight = new Map<string, Promise<Result<void>>>();
  const listeners = new Set<() => void>();
  let state: SaveState = { status: "idle" };

  const setState = (next: SaveState) => {
    state = next;
    for (const listener of listeners) {
      listener();
    }
  };

  const send = (directory: string): Promise<Result<void>> => {
    const running = inFlight.get(directory);
    if (running) {
      // The edit made while this request was out is still dirty; send it once the request returns.
      return running.then(() => (dirty.has(directory) ? send(directory) : { ok: true, value: undefined }));
    }
    clearTimeout(timers.get(directory));
    timers.delete(directory);
    dirty.delete(directory);
    setState({ status: "saving" });
    const request = put(directory, read(directory)).then((result): Result<void> => {
      inFlight.delete(directory);
      if (!result.ok) {
        dirty.add(directory);
        setState({ status: "failed", error: result.error });
        return result;
      }
      if (inFlight.size === 0 && dirty.size === 0) {
        setState({ status: "saved" });
      }
      return { ok: true, value: undefined };
    });
    inFlight.set(directory, request);
    return request;
  };

  return {
    schedule(directory) {
      dirty.add(directory);
      clearTimeout(timers.get(directory));
      timers.set(
        directory,
        setTimeout(() => void send(directory), delayMs),
      );
    },
    async flush() {
      const pending = new Set([...dirty, ...inFlight.keys()]);
      const results = await Promise.all([...pending].map(send));
      return results.find((result) => !result.ok) ?? { ok: true, value: undefined };
    },
    hasUnsaved: (directory) => dirty.has(directory) || inFlight.has(directory),
    current: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
