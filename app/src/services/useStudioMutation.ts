import { useCallback, useState } from "react";
import type { Result, StudioError } from "../domain/result";
import type { StudioRepository } from "../session/repository.types";
import { useStudioServices } from "./StudioServices";

// === TYPES ===

export type MutationState =
  | { status: "idle" }
  | { status: "saving" }
  | { status: "failed"; error: StudioError };

// === PUBLIC API ===

/**
 * Runs a write and refreshes every query when it succeeds. A failure stays in `state` for the screen to show
 * beside the unsaved input, which the screen keeps so the person can retry.
 */
export function useStudioMutation(): {
  state: MutationState;
  run<T>(write: (repository: StudioRepository) => Promise<Result<T>>): Promise<Result<T>>;
} {
  const { repository, revision } = useStudioServices();
  const [state, setState] = useState<MutationState>({ status: "idle" });

  const run = useCallback(
    async <T>(write: (repository: StudioRepository) => Promise<Result<T>>): Promise<Result<T>> => {
      setState({ status: "saving" });
      const result = await write(repository);
      if (result.ok) {
        setState({ status: "idle" });
        revision.bump();
      } else {
        setState({ status: "failed", error: result.error });
      }
      return result;
    },
    [repository, revision],
  );

  return { state, run };
}
