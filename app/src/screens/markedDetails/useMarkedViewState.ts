import { useCallback, useEffect, useState } from "react";
import type { WorkspaceId } from "../../domain/ids";
import { type BrowseBy, DEFAULT_FILTERS, type MarkedFilters } from "./markedOverview";

// === PUBLIC API ===

/**
 * The overview's filters, kept in sessionStorage per workspace so Back from a design returns to the same view.
 * Scroll position is saved alongside and read once, when the screen mounts.
 */
export function useMarkedViewState(workspaceId: WorkspaceId): {
  filters: MarkedFilters;
  setFilters: (next: MarkedFilters) => void;
  savedScrollPx: number;
  saveScrollPx: (scrollPx: number) => void;
} {
  const storageKey = `${STORAGE_PREFIX}${workspaceId}`;
  const [saved] = useState(() => readSaved(storageKey));
  const [filters, setFilters] = useState(saved.filters);

  useEffect(
    () => writeSaved(storageKey, { filters, scrollPx: readSaved(storageKey).scrollPx }),
    [storageKey, filters],
  );
  const saveScrollPx = useCallback(
    (scrollPx: number) => writeSaved(storageKey, { filters: readSaved(storageKey).filters, scrollPx }),
    [storageKey],
  );

  return { filters, setFilters, savedScrollPx: saved.scrollPx, saveScrollPx };
}

// === PRIVATE HELPERS ===

const STORAGE_PREFIX = "artificialselection-marked-view:";
const BROWSE_MODES: readonly BrowseBy[] = ["aspect", "round", "rating"];

interface SavedView {
  filters: MarkedFilters;
  scrollPx: number;
}

function readSaved(storageKey: string): SavedView {
  const fallback = { filters: DEFAULT_FILTERS, scrollPx: 0 };
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(storageKey) ?? "null");
    if (typeof parsed !== "object" || parsed === null) {
      return fallback;
    }
    const { filters, scrollPx } = parsed as Partial<SavedView>;
    return {
      filters: { ...DEFAULT_FILTERS, ...filters, browseBy: validBrowseBy(filters?.browseBy) },
      scrollPx: typeof scrollPx === "number" ? scrollPx : 0,
    };
  } catch {
    return fallback;
  }
}

function validBrowseBy(value: unknown): BrowseBy {
  return BROWSE_MODES.find((mode) => mode === value) ?? DEFAULT_FILTERS.browseBy;
}

function writeSaved(storageKey: string, view: SavedView): void {
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify(view));
  } catch {
    // Private windows can refuse storage; the view simply is not remembered.
  }
}
