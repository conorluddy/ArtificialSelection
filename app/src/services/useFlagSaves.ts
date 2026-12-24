import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { VariantId } from "../domain/ids";
import { useStudioServices } from "./StudioServices";

// === PUBLIC API ===

const NONE: ReadonlySet<VariantId> = new Set();

/**
 * Which variants hold a flag that has not reached the session folder because a save failed, so the failure can
 * be shown beside each of them. `track` a variant when its flag changes; `retry` sends everything waiting.
 */
export function useFlagSaves(): {
  failedVariantIds: ReadonlySet<VariantId>;
  track(variantId: VariantId): void;
  retry(): void;
} {
  const { saves } = useStudioServices().repository;
  const saveState = useSyncExternalStore(saves.subscribe, saves.current);
  const [changed, setChanged] = useState<ReadonlySet<VariantId>>(NONE);

  useEffect(() => {
    // `saved` means nothing is waiting or in flight, so every tracked flag is in the folder.
    if (saveState.status === "saved") {
      setChanged(NONE);
    }
  }, [saveState]);

  const track = useCallback(
    (variantId: VariantId) => setChanged((current) => new Set(current).add(variantId)),
    [],
  );
  const retry = useCallback(() => void saves.flush(), [saves]);
  return { failedVariantIds: saveState.status === "failed" ? changed : NONE, track, retry };
}
