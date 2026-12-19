import { type DependencyList, useEffect, useState, useSyncExternalStore } from "react";
import type { Result, StudioError } from "../domain/result";
import type { StudioRepository } from "../session/repository.types";
import { useStudioServices } from "./StudioServices";

// === TYPES ===

export type QueryState<T> =
  | { status: "loading" }
  | { status: "ready"; value: T }
  | { status: "failed"; error: StudioError };

// === PUBLIC API ===

/**
 * Loads from storage and re-loads whenever stored data changes. While re-loading, the last value stays on screen,
 * so lists do not flash. `load` must be stable for the given `dependencies`.
 */
export function useStudioQuery<T>(
  load: (repository: StudioRepository) => Promise<Result<T>>,
  dependencies: DependencyList,
): QueryState<T> {
  const { repository, revision } = useStudioServices();
  const currentRevision = useSyncExternalStore(revision.subscribe, revision.current);
  const [state, setState] = useState<QueryState<T>>({ status: "loading" });

  // biome-ignore lint/correctness/useExhaustiveDependencies: `load` is keyed by the caller's dependencies.
  useEffect(() => {
    let isCurrent = true;
    void load(repository).then((result) => {
      if (isCurrent) {
        setState(
          result.ok ? { status: "ready", value: result.value } : { status: "failed", error: result.error },
        );
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [repository, currentRevision, ...dependencies]);

  return state;
}
