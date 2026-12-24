import type { HTMLAttributes } from "react";

// === TYPES ===

/** The person's verdict on the whole design. */
export type VariantTileFlag = "pick" | "reject";

/** done: a design to open. pending: still generating. failed: generation failed, retry offered. */
export type VariantState = "done" | "pending" | "failed";

export interface VariantTileProps extends HTMLAttributes<HTMLDivElement> {
  /** Stable variant ID, e.g. "V-07". */
  variantId: string;
  /** Default "done". */
  state?: VariantState | undefined;
  /** The design, shown whole, never cropped. */
  src?: string | undefined;
  /** CSS aspect-ratio of the canvas; default "4 / 5". */
  aspectRatio?: string | undefined;
  /** Number of marked regions; hidden when 0. */
  markCount?: number | undefined;
  /** Keyboard focus or last opened. */
  isSelected?: boolean | undefined;
  /** The design's flag, or null for none. Left out, the tile has no flag controls. */
  flag?: VariantTileFlag | null | undefined;
  /** Called with the flag whose control was pressed; pressing the one that is set means clear it. */
  onFlag?: ((flag: VariantTileFlag) => void) | undefined;
  /** Shows the flag but refuses changes, e.g. once the round is sent. */
  isFlagLocked?: boolean | undefined;
  /** Set when the flag has not been saved: shows the fault with a retry. */
  onRetryFlagSave?: (() => void) | undefined;
  onOpen?: (() => void) | undefined;
  onRetry?: (() => void) | undefined;
}
