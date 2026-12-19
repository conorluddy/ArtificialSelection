import type { CanvasSize, RegionRect } from "../../domain/studio.types";

// Pure geometry for the inspect canvas: zoom scale, screen ↔ artwork pixels, keyboard nudges and popover placement.
// Regions live in artwork pixels; only the drawing multiplies by the current scale.

// === TYPES ===

export type ZoomMode = "fit" | "actual";

export interface Point {
  xPx: number;
  yPx: number;
}

export interface Size {
  widthPx: number;
  heightPx: number;
}

/** A box in screen (CSS) pixels relative to some container. */
export interface Box extends Point, Size {}

export type NudgeDirection = "left" | "right" | "up" | "down";

// === PUBLIC API ===

/** Margin of artboard backing kept on every side of the artwork, in screen pixels. */
export const ARTBOARD_MARGIN_PX = 28;
/** Smallest drawn region, in artwork pixels; anything smaller is treated as a click. */
export const MINIMUM_REGION_PX = 8;

/** Fit shows the whole design inside the viewport (never enlarged past 100%); actual is 1:1. */
export function scaleForZoom(mode: ZoomMode, artwork: CanvasSize, viewport: Size): number {
  if (mode === "actual") {
    return 1;
  }
  const availableWidthPx = Math.max(viewport.widthPx - 2 * ARTBOARD_MARGIN_PX, 1);
  const availableHeightPx = Math.max(viewport.heightPx - 2 * ARTBOARD_MARGIN_PX, 1);
  return Math.min(availableWidthPx / artwork.widthPx, availableHeightPx / artwork.heightPx, 1);
}

/** The rectangle spanned by two screen points over the artwork, in whole artwork pixels, kept inside the artwork. */
export function rectBetween(start: Point, end: Point, scale: number, artwork: CanvasSize): RegionRect {
  const left = clamp(Math.min(start.xPx, end.xPx) / scale, 0, artwork.widthPx);
  const top = clamp(Math.min(start.yPx, end.yPx) / scale, 0, artwork.heightPx);
  const right = clamp(Math.max(start.xPx, end.xPx) / scale, 0, artwork.widthPx);
  const bottom = clamp(Math.max(start.yPx, end.yPx) / scale, 0, artwork.heightPx);
  const xPx = Math.round(left);
  const yPx = Math.round(top);
  return { xPx, yPx, widthPx: Math.round(right) - xPx, heightPx: Math.round(bottom) - yPx };
}

export function isLargeEnough(rect: RegionRect): boolean {
  return rect.widthPx >= MINIMUM_REGION_PX && rect.heightPx >= MINIMUM_REGION_PX;
}

/** R: a quarter-size rectangle at the centre of the artwork. */
export function defaultRegionRect(artwork: CanvasSize): RegionRect {
  const widthPx = Math.round(artwork.widthPx / 4);
  const heightPx = Math.round(artwork.heightPx / 4);
  return {
    xPx: Math.round((artwork.widthPx - widthPx) / 2),
    yPx: Math.round((artwork.heightPx - heightPx) / 2),
    widthPx,
    heightPx,
  };
}

/** Arrow keys move; with Shift they resize from the bottom-right corner. Always stays inside the artwork. */
export function nudgeRect(
  rect: RegionRect,
  direction: NudgeDirection,
  isResize: boolean,
  stepPx: number,
  artwork: CanvasSize,
): RegionRect {
  const deltaX = direction === "left" ? -stepPx : direction === "right" ? stepPx : 0;
  const deltaY = direction === "up" ? -stepPx : direction === "down" ? stepPx : 0;
  if (isResize) {
    return {
      ...rect,
      widthPx: clamp(rect.widthPx + deltaX, MINIMUM_REGION_PX, artwork.widthPx - rect.xPx),
      heightPx: clamp(rect.heightPx + deltaY, MINIMUM_REGION_PX, artwork.heightPx - rect.yPx),
    };
  }
  return {
    ...rect,
    xPx: clamp(rect.xPx + deltaX, 0, artwork.widthPx - rect.widthPx),
    yPx: clamp(rect.yPx + deltaY, 0, artwork.heightPx - rect.heightPx),
  };
}

/** A region's box on screen, relative to the artwork's top-left corner. */
export function toScreenBox(rect: RegionRect, scale: number): Box {
  return {
    xPx: rect.xPx * scale,
    yPx: rect.yPx * scale,
    widthPx: rect.widthPx * scale,
    heightPx: rect.heightPx * scale,
  };
}

/**
 * Where the popover goes so it never covers the region: right, left, below, then above, in the first side with room.
 * Without room on any side it takes the roomiest horizontal side, clamped into the container.
 */
export function placePopover(region: Box, popover: Size, container: Size, gapPx = 12): Point {
  const clampY = (yPx: number) => clamp(yPx, gapPx, container.heightPx - popover.heightPx - gapPx);
  const clampX = (xPx: number) => clamp(xPx, gapPx, container.widthPx - popover.widthPx - gapPx);
  const spaceRightPx = container.widthPx - (region.xPx + region.widthPx) - gapPx;
  const spaceLeftPx = region.xPx - gapPx;
  const spaceBelowPx = container.heightPx - (region.yPx + region.heightPx) - gapPx;
  const spaceAbovePx = region.yPx - gapPx;
  if (spaceRightPx >= popover.widthPx + gapPx) {
    return { xPx: region.xPx + region.widthPx + gapPx, yPx: clampY(region.yPx) };
  }
  if (spaceLeftPx >= popover.widthPx + gapPx) {
    return { xPx: region.xPx - gapPx - popover.widthPx, yPx: clampY(region.yPx) };
  }
  if (spaceBelowPx >= popover.heightPx + gapPx) {
    return { xPx: clampX(region.xPx), yPx: region.yPx + region.heightPx + gapPx };
  }
  if (spaceAbovePx >= popover.heightPx + gapPx) {
    return { xPx: clampX(region.xPx), yPx: region.yPx - gapPx - popover.heightPx };
  }
  const xPx = spaceRightPx >= spaceLeftPx ? container.widthPx - popover.widthPx - gapPx : gapPx;
  return { xPx: Math.max(xPx, gapPx), yPx: clampY(region.yPx) };
}

/** Width that fits a crop of this shape inside a thumbnail box, so tall crops do not overflow. */
export function thumbWidthFor(rect: RegionRect, box: Size): number {
  return Math.max(1, Math.round(Math.min(box.widthPx, (box.heightPx * rect.widthPx) / rect.heightPx)));
}

/** "704 × 298 AT 66, 76" */
export function describeRect(rect: RegionRect): string {
  return `${rect.widthPx} × ${rect.heightPx} AT ${rect.xPx}, ${rect.yPx}`;
}

// === PRIVATE HELPERS ===

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), Math.max(minimum, maximum));
}
