import { RegionOutline } from "@ui";
import { type PointerEvent, type RefObject, useRef } from "react";
import { ArtworkCanvas } from "../../components/ArtworkCanvas";
import type { RegionId } from "../../domain/ids";
import type { Artwork, Brief, Region, RegionRect } from "../../domain/studio.types";
import styles from "./Inspect.module.css";
import { isLargeEnough, type Point, rectBetween, toScreenBox } from "./regionGeometry";

// === TYPES ===

/** An unsaved region: being dragged, or placed with R and adjusted with the arrow keys. */
export type RegionDraft =
  | { kind: "none" }
  | { kind: "drawing"; rect: RegionRect }
  | { kind: "placed"; rect: RegionRect };

export interface InspectCanvasProps {
  artwork: Artwork | null;
  brief: Brief;
  variantLabel: string;
  scale: number;
  regions: readonly Region[];
  selectedRegionId: RegionId | null;
  draft: RegionDraft;
  isMarking: boolean;
  isOverlayHidden: boolean;
  viewportRef: RefObject<HTMLDivElement>;
  artboardRef: RefObject<HTMLDivElement>;
  onViewportScroll: () => void;
  onDraftChange: (draft: RegionDraft) => void;
  onDrawComplete: (rect: RegionRect) => void;
  onSelectRegion: (regionId: RegionId | null) => void;
}

// === PUBLIC API ===

/**
 * The artwork on its backing with region outlines. In Mark mode a drag draws a region anywhere, empty space
 * included; otherwise a drag pans (at 100%) and a click selects the region under the pointer.
 */
export function InspectCanvas(props: InspectCanvasProps) {
  const { artwork, brief, scale, regions, selectedRegionId, draft, isOverlayHidden } = props;
  const gesture = useRef<Gesture | null>(null);
  const widthPx = Math.round(brief.canvas.widthPx * scale);
  const heightPx = Math.round(brief.canvas.heightPx * scale);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    const viewport = props.viewportRef.current;
    gesture.current = {
      start: pointOnArtwork(event, props.artboardRef),
      clientStart: { xPx: event.clientX, yPx: event.clientY },
      scrollStart: { xPx: viewport?.scrollLeft ?? 0, yPx: viewport?.scrollTop ?? 0 },
      hasMoved: false,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    if (!current) {
      return;
    }
    const movedPx = Math.hypot(
      event.clientX - current.clientStart.xPx,
      event.clientY - current.clientStart.yPx,
    );
    current.hasMoved = current.hasMoved || movedPx > 3;
    if (props.isMarking) {
      const rect = rectBetween(current.start, pointOnArtwork(event, props.artboardRef), scale, brief.canvas);
      props.onDraftChange({ kind: "drawing", rect });
      return;
    }
    const viewport = props.viewportRef.current;
    if (viewport) {
      viewport.scrollLeft = current.scrollStart.xPx - (event.clientX - current.clientStart.xPx);
      viewport.scrollTop = current.scrollStart.yPx - (event.clientY - current.clientStart.yPx);
    }
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current;
    gesture.current = null;
    if (!current) {
      return;
    }
    const end = pointOnArtwork(event, props.artboardRef);
    if (props.isMarking && current.hasMoved) {
      const rect = rectBetween(current.start, end, scale, brief.canvas);
      props.onDraftChange({ kind: "none" });
      if (isLargeEnough(rect)) {
        props.onDrawComplete(rect);
      }
      return;
    }
    if (!current.hasMoved) {
      props.onSelectRegion(regionAt(regions, end, scale)?.id ?? null);
    }
  };

  return (
    <div
      ref={props.viewportRef}
      className={styles.viewport}
      data-marking={props.isMarking || undefined}
      onScroll={props.onViewportScroll}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        gesture.current = null;
      }}
      data-testid="inspect-viewport"
    >
      <div className={styles.backing}>
        <div ref={props.artboardRef} className={styles.artboard} style={{ width: widthPx, height: heightPx }}>
          {artwork ? (
            <ArtworkCanvas
              artwork={artwork}
              brief={brief}
              displayWidthPx={widthPx}
              label={props.variantLabel}
            />
          ) : (
            <div className={styles.artworkMissing}>Not generated yet</div>
          )}
          {isOverlayHidden ? null : (
            <div className={styles.overlay} aria-hidden="true">
              {regions.map((region) => (
                <RegionOutline
                  key={region.id}
                  {...toOutlineBox(region.rect, scale)}
                  label={regionLabel(region)}
                  state={region.id === selectedRegionId ? "selected" : "saved"}
                />
              ))}
              {draft.kind === "none" ? null : (
                <RegionOutline
                  {...toOutlineBox(draft.rect, scale)}
                  label={`${draft.rect.widthPx} × ${draft.rect.heightPx} · DRAWING`}
                  state="drawing"
                  data-testid="region-draft"
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function regionLabel(region: Region): string {
  return `M-${String(region.number).padStart(2, "0")}`;
}

// === PRIVATE HELPERS ===

interface Gesture {
  start: Point;
  clientStart: Point;
  scrollStart: Point;
  hasMoved: boolean;
}

function pointOnArtwork(event: PointerEvent, artboardRef: RefObject<HTMLDivElement>): Point {
  const bounds = artboardRef.current?.getBoundingClientRect();
  return { xPx: event.clientX - (bounds?.left ?? 0), yPx: event.clientY - (bounds?.top ?? 0) };
}

/** The smallest region under the point, so a detail inside a larger region can still be picked. */
function regionAt(regions: readonly Region[], point: Point, scale: number): Region | undefined {
  const xPx = point.xPx / scale;
  const yPx = point.yPx / scale;
  const hits = regions.filter(
    ({ rect }) =>
      xPx >= rect.xPx && xPx <= rect.xPx + rect.widthPx && yPx >= rect.yPx && yPx <= rect.yPx + rect.heightPx,
  );
  return hits.sort((a, b) => a.rect.widthPx * a.rect.heightPx - b.rect.widthPx * b.rect.heightPx)[0];
}

function toOutlineBox(rect: RegionRect, scale: number) {
  const box = toScreenBox(rect, scale);
  return { xPx: box.xPx, yPx: box.yPx, widthPx: box.widthPx, heightPx: box.heightPx };
}
