import type { RoundId } from "../../domain/ids";

// === TYPES ===

export const SHEET_FILTERS = ["all", "picked", "rejected", "unflagged", "marked"] as const;
export type SheetFilter = (typeof SHEET_FILTERS)[number];

/** What a reviewer needs back after opening a tile: the filter, how far they had scrolled and which variant was current. */
export interface SheetMemory {
  filter: SheetFilter;
  scrollTopPx: number;
  /** The number of the current variant, or null before the person has moved or opened one. */
  currentVariantNumber: number | null;
}

// === PUBLIC API ===

export const EMPTY_SHEET_MEMORY: SheetMemory = {
  filter: "all",
  scrollTopPx: 0,
  currentVariantNumber: null,
};

/** Per round and per browser tab: a fresh tab starts at the top with everything showing. */
export function readSheetMemory(roundId: RoundId): SheetMemory {
  try {
    const stored = window.sessionStorage.getItem(storageKey(roundId));
    return stored ? parseSheetMemory(stored) : EMPTY_SHEET_MEMORY;
  } catch {
    return EMPTY_SHEET_MEMORY;
  }
}

export function writeSheetMemory(roundId: RoundId, memory: SheetMemory): void {
  try {
    window.sessionStorage.setItem(storageKey(roundId), JSON.stringify(memory));
  } catch {
    // Remembering is a convenience; a full or blocked store must not break the sheet.
  }
}

/** A stored or clicked value as a filter; anything unknown is "all". */
export function asSheetFilter(value: unknown): SheetFilter {
  return SHEET_FILTERS.find((filter) => filter === value) ?? "all";
}

// === PRIVATE HELPERS ===

function storageKey(roundId: RoundId): string {
  return `artificialselection:sheet:${roundId}`;
}

function parseSheetMemory(stored: string): SheetMemory {
  try {
    const value: unknown = JSON.parse(stored);
    if (typeof value !== "object" || value === null) {
      return EMPTY_SHEET_MEMORY;
    }
    const { filter, scrollTopPx, currentVariantNumber } = value as Partial<
      Record<keyof SheetMemory, unknown>
    >;
    return {
      filter: asSheetFilter(filter),
      scrollTopPx: typeof scrollTopPx === "number" ? scrollTopPx : 0,
      currentVariantNumber: typeof currentVariantNumber === "number" ? currentVariantNumber : null,
    };
  } catch {
    return EMPTY_SHEET_MEMORY;
  }
}
