import type { HTMLAttributes } from "react";

// === TYPES ===

/** horizontal: a row or section border. vertical: a rule between top-bar items. */
export type DividerOrientation = "horizontal" | "vertical";

/** divider: sel-line-divider, for row borders. strong: sel-line-strong, for top-bar rules. */
export type DividerTone = "divider" | "strong";

export interface DividerProps extends HTMLAttributes<HTMLSpanElement> {
  /** Default "horizontal". */
  orientation?: DividerOrientation | undefined;
  /** Default "divider". */
  tone?: DividerTone | undefined;
  /** Length of a vertical rule in px. Default 14, the top-bar rule. A horizontal rule fills its container. */
  lengthPx?: number | undefined;
}
