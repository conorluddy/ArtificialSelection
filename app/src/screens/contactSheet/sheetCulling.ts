import type { VariantId } from "../../domain/ids";
import type { Variant, VariantFlag } from "../../domain/studio.types";
import type { SheetFilter } from "./sheetMemory";

// Which variants a filter shows, which one is current, and where an arrow key goes. Pure, so the sheet's
// keyboard rules can be read and tested without a page.

// === TYPES ===

export type SheetMove = "left" | "right" | "up" | "down";

// === PUBLIC API ===

/** The variants each filter shows, in sheet order. A variant with no flag is unflagged whether or not it is marked. */
export function variantsByFilter(
  variants: readonly Variant[],
  flagByVariant: ReadonlyMap<VariantId, VariantFlag>,
  markCountByVariant: ReadonlyMap<VariantId, number>,
): Record<SheetFilter, readonly Variant[]> {
  return {
    all: variants,
    picked: variants.filter((variant) => flagByVariant.get(variant.id) === "pick"),
    rejected: variants.filter((variant) => flagByVariant.get(variant.id) === "reject"),
    unflagged: variants.filter((variant) => !flagByVariant.has(variant.id)),
    marked: variants.filter((variant) => (markCountByVariant.get(variant.id) ?? 0) > 0),
  };
}

/**
 * The current variant among those shown. When the remembered one is no longer shown (it was flagged out of the
 * filter, or the filter changed), the next shown variant takes over, or the last one when there is none after
 * it. Null only when nothing is shown.
 */
export function currentVariantAmong(shown: readonly Variant[], currentNumber: number | null): Variant | null {
  if (currentNumber === null) {
    return shown[0] ?? null;
  }
  return shown.find((variant) => variant.number >= currentNumber) ?? shown.at(-1) ?? null;
}

/** The variant an arrow key reaches from `current` on a grid `columnCount` wide, or null past either end. */
export function neighbourOf(
  shown: readonly Variant[],
  current: Variant,
  move: SheetMove,
  columnCount: number,
): Variant | null {
  const index = shown.findIndex((variant) => variant.id === current.id);
  if (index < 0) {
    return null;
  }
  // Left and right follow reading order across row ends, so one key walks the whole sheet.
  const columns = Math.max(1, columnCount);
  const steps: Record<SheetMove, number> = { left: -1, right: 1, up: -columns, down: columns };
  return shown[index + steps[move]] ?? null;
}
