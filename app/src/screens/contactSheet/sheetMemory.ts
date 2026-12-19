import type { RoundId } from "../../domain/ids";

// === TYPES ===

export type SheetFilter = "all" | "marked";

/** What a reviewer needs back after opening a tile: the filter, how far they had scrolled and where focus was. */
export interface SheetMemory {
  filter: SheetFilter;
  scrollTopPx: number;
  /** The variant number of the tile last opened, or null when none has been. */
  openedVariantNumber: number | null;
}

// === PUBLIC API ===

export const EMPTY_SHEET_MEMORY: SheetMemory = { filter: "all", scrollTopPx: 0, openedVariantNumber: null };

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
    const { filter, scrollTopPx, openedVariantNumber } = value as Partial<Record<keyof SheetMemory, unknown>>;
    return {
      filter: filter === "marked" ? "marked" : "all",
      scrollTopPx: typeof scrollTopPx === "number" ? scrollTopPx : 0,
      openedVariantNumber: typeof openedVariantNumber === "number" ? openedVariantNumber : null,
    };
  } catch {
    return EMPTY_SHEET_MEMORY;
  }
}
