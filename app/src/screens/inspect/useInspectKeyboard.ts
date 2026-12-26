import { useEffect, useRef } from "react";
import type { CanvasSize, RegionRect, VariantFlag } from "../../domain/studio.types";
import type { RegionDraft } from "./InspectCanvas";
import { defaultRegionRect, type NudgeDirection, nudgeRect } from "./regionGeometry";

// === TYPES ===

export interface InspectKeyboardOptions {
  /** False on a round that is locked or still rendering. */
  isMarking: boolean;
  isPopoverOpen: boolean;
  draft: RegionDraft;
  artwork: CanvasSize;
  onDraftChange: (draft: RegionDraft) => void;
  onSaveDraft: (rect: RegionRect) => void;
  onClosePopover: () => void;
  /** Delete or Backspace on a round that can take marks, with a region's popover open. */
  onRemoveSelected: () => void;
  /** Escape with nothing placed and no popover open. */
  onLeave: () => void;
  onPrevious: () => void;
  onNext: () => void;
  /** P or X on a round that can take marks: the same key again clears the flag. */
  onFlag: (flag: VariantFlag) => void;
}

// === PUBLIC API ===

/** Step for arrow keys, in artwork pixels; Alt moves by one pixel. */
export const NUDGE_STEP_PX = 10;

/**
 * The keyboard path. On a round that can take marks, R places a region; while one is placed the arrows move it,
 * Shift+arrows resize it, Enter saves and Escape cancels. With none placed the arrows go to the previous and next
 * variant, P and X pick or reject the design, and Escape closes an open popover or else leaves the screen. Delete or Backspace
 * removes the region whose popover is open. Keys typed into fields are left alone.
 */
export function useInspectKeyboard(options: InspectKeyboardOptions): void {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || isTypingTarget(event.target)) {
        return;
      }
      // Alt belongs to the one-pixel nudge of a placed region; with nothing placed it is not ours.
      if (event.altKey && latest.current.draft.kind !== "placed") {
        return;
      }
      if (handleKey(event, latest.current)) {
        event.preventDefault();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}

// === PRIVATE HELPERS ===

const ARROW_DIRECTIONS: Readonly<Record<string, NudgeDirection>> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

const REMOVE_KEYS: ReadonlySet<string> = new Set(["Delete", "Backspace"]);

const FLAG_KEYS: Readonly<Record<string, VariantFlag>> = { p: "pick", x: "reject" };

/** Returns whether the key was used. */
function handleKey(event: KeyboardEvent, options: InspectKeyboardOptions): boolean {
  const { draft } = options;
  if (event.key === "Escape") {
    return handleEscape(event, options);
  }
  if (options.isMarking && (event.key === "r" || event.key === "R")) {
    options.onDraftChange({ kind: "placed", rect: defaultRegionRect(options.artwork) });
    return true;
  }
  if (draft.kind !== "placed") {
    return handleBrowsingKey(event, options);
  }
  const direction = ARROW_DIRECTIONS[event.key];
  if (direction) {
    const stepPx = event.altKey ? 1 : NUDGE_STEP_PX;
    const rect = nudgeRect(draft.rect, direction, event.shiftKey, stepPx, options.artwork);
    options.onDraftChange({ kind: "placed", rect });
    return true;
  }
  if (event.key === "Enter") {
    options.onDraftChange({ kind: "none" });
    options.onSaveDraft(draft.rect);
    return true;
  }
  return false;
}

function handleEscape(event: KeyboardEvent, options: InspectKeyboardOptions): boolean {
  if (options.draft.kind !== "none") {
    options.onDraftChange({ kind: "none" });
    return true;
  }
  if (options.isPopoverOpen) {
    options.onClosePopover();
    return true;
  }
  // Holding Escape to close a popover must not carry on out of the screen.
  if (event.repeat) {
    return false;
  }
  options.onLeave();
  return true;
}

function handleBrowsingKey(event: KeyboardEvent, options: InspectKeyboardOptions): boolean {
  if (REMOVE_KEYS.has(event.key) && options.isPopoverOpen && options.isMarking && !event.repeat) {
    options.onRemoveSelected();
    return true;
  }
  if (options.isPopoverOpen || isInteractiveTarget(event.target)) {
    return false;
  }
  if (event.key === "ArrowLeft") {
    options.onPrevious();
    return true;
  }
  if (event.key === "ArrowRight") {
    options.onNext();
    return true;
  }
  const flag = FLAG_KEYS[event.key.toLowerCase()];
  if (flag && options.isMarking) {
    options.onFlag(flag);
    return true;
  }
  return false;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  // The stars are radios: they take focus but no text.
  if (target instanceof HTMLInputElement && target.type === "radio") {
    return false;
  }
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** Arrow keys inside a control group (stars, segmented) belong to that control. */
function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest("fieldset") !== null;
}
