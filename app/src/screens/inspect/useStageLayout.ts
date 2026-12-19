import { type RefObject, useCallback, useEffect, useLayoutEffect, useState } from "react";
import type { RegionRect } from "../../domain/studio.types";
import { type Point, placePopover, type Size, toScreenBox } from "./regionGeometry";

// === PUBLIC API ===

/** Used before the viewport has been measured, and in environments without layout (tests). */
export const FALLBACK_VIEWPORT: Size = { widthPx: 800, heightPx: 600 };

/** The canvas viewport's size, kept current through window and panel resizes. */
export function useViewportSize(viewportRef: RefObject<HTMLElement>): Size {
  const [size, setSize] = useState<Size>(FALLBACK_VIEWPORT);
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    const measure = () => {
      const { clientWidth, clientHeight } = viewport;
      if (clientWidth > 0 && clientHeight > 0) {
        setSize((previous) =>
          previous.widthPx === clientWidth && previous.heightPx === clientHeight
            ? previous
            : { widthPx: clientWidth, heightPx: clientHeight },
        );
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [viewportRef]);
  return size;
}

export interface PopoverPositionOptions {
  stageRef: RefObject<HTMLElement>;
  artboardRef: RefObject<HTMLElement>;
  popoverRef: RefObject<HTMLElement>;
  rect: RegionRect | null;
  scale: number;
}

/** Keeps the popover beside the selected region, recomputed on zoom, scroll, resize and its own size changes. */
export function usePopoverPosition(options: PopoverPositionOptions): {
  position: Point;
  refresh: () => void;
} {
  const { stageRef, artboardRef, popoverRef, rect, scale } = options;
  const [position, setPosition] = useState<Point>({ xPx: 12, yPx: 12 });
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((value) => value + 1), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tick` re-measures after scroll and resize.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const artboard = artboardRef.current;
    if (!rect || !stage || !artboard) {
      return;
    }
    const stageBounds = stage.getBoundingClientRect();
    const artboardBounds = artboard.getBoundingClientRect();
    const box = toScreenBox(rect, scale);
    const region = {
      ...box,
      xPx: box.xPx + artboardBounds.left - stageBounds.left,
      yPx: box.yPx + artboardBounds.top - stageBounds.top,
    };
    const popoverSize = {
      widthPx: popoverRef.current?.offsetWidth || 372,
      heightPx: popoverRef.current?.offsetHeight || 420,
    };
    const container = { widthPx: stage.clientWidth || 1200, heightPx: stage.clientHeight || 700 };
    const next = placePopover(region, popoverSize, container);
    setPosition((previous) => (previous.xPx === next.xPx && previous.yPx === next.yPx ? previous : next));
  }, [rect, scale, tick, stageRef, artboardRef, popoverRef]);

  const isOpen = rect !== null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-attach to the popover each time it opens.
  useEffect(() => {
    window.addEventListener("resize", refresh);
    const popover = popoverRef.current;
    const observer =
      popover && typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => refresh()) : null;
    if (popover) {
      observer?.observe(popover);
    }
    return () => {
      window.removeEventListener("resize", refresh);
      observer?.disconnect();
    };
  }, [refresh, popoverRef, isOpen]);

  return { position, refresh };
}
