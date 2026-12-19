import { useEffect, useMemo, useRef, useState } from "react";
import type { Artwork, Brief, RegionRect } from "../domain/studio.types";

// === PUBLIC API ===

export interface ArtworkCanvasProps {
  artwork: Artwork;
  brief: Brief;
  /** CSS width; the height follows the canvas proportions (or the crop's). */
  displayWidthPx: number;
  /** Show only this part of the artwork, in artwork pixels: crops, thumbnails of regions. */
  crop?: RegionRect | undefined;
  /** What the image shows, for screen readers, e.g. "V-07". */
  label: string;
  className?: string | undefined;
}

/**
 * Draws a variant image the agent rendered, whole or cropped, scaled into a canvas sized for the screen.
 * Region rects are in the brief's canvas pixels; an image of another size is scaled to match.
 */
export function ArtworkCanvas({
  artwork,
  brief,
  displayWidthPx,
  crop,
  label,
  className,
}: ArtworkCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const source = useMemo(
    () => crop ?? { xPx: 0, yPx: 0, widthPx: brief.canvas.widthPx, heightPx: brief.canvas.heightPx },
    [crop, brief.canvas.widthPx, brief.canvas.heightPx],
  );
  const displayHeightPx = Math.round((displayWidthPx * source.heightPx) / source.widthPx);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    let isCurrent = true;
    void loadImage(artwork.imageUrl).then((image) => {
      if (!isCurrent) {
        return;
      }
      if (!image) {
        setError("The image did not load.");
        return;
      }
      setError(drawScaled(image, brief, source, canvas, displayWidthPx, displayHeightPx));
    });
    return () => {
      isCurrent = false;
    };
  }, [artwork.imageUrl, brief, source, displayWidthPx, displayHeightPx]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      role="img"
      aria-label={error ? `${label}: could not be drawn. ${error}` : label}
      style={{ width: displayWidthPx, height: displayHeightPx, display: "block" }}
    />
  );
}

// === PRIVATE HELPERS ===

/** One decode per image URL, shared by every canvas that shows it (tiles, crops, the inspect stage). */
const imageByUrl = new Map<string, Promise<HTMLImageElement | null>>();

function loadImage(url: string): Promise<HTMLImageElement | null> {
  const cached = imageByUrl.get(url);
  if (cached) {
    return cached;
  }
  const loading = new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => {
      imageByUrl.delete(url);
      resolve(null);
    };
    image.src = url;
  });
  imageByUrl.set(url, loading);
  return loading;
}

function drawScaled(
  image: HTMLImageElement,
  brief: Brief,
  source: RegionRect,
  canvas: HTMLCanvasElement,
  displayWidthPx: number,
  displayHeightPx: number,
): string | null {
  const pixelRatio = window.devicePixelRatio || 1;
  canvas.width = Math.round(displayWidthPx * pixelRatio);
  canvas.height = Math.round(displayHeightPx * pixelRatio);
  const context = canvas.getContext("2d");
  if (!context) {
    return "This browser gave no 2D canvas.";
  }
  const scaleX = image.naturalWidth / brief.canvas.widthPx;
  const scaleY = image.naturalHeight / brief.canvas.heightPx;
  context.imageSmoothingQuality = "high";
  context.drawImage(
    image,
    source.xPx * scaleX,
    source.yPx * scaleY,
    source.widthPx * scaleX,
    source.heightPx * scaleY,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return null;
}
