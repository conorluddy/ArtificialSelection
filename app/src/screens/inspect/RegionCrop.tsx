import { ArtworkCanvas } from "../../components/ArtworkCanvas";
import type { Artwork, Brief, RegionRect } from "../../domain/studio.types";
import styles from "./Inspect.module.css";
import { thumbWidthFor } from "./regionGeometry";

// === PUBLIC API ===

export interface RegionCropProps {
  artwork: Artwork | null;
  brief: Brief;
  rect: RegionRect;
  widthPx: number;
  heightPx: number;
  label: string;
}

/** A region's crop drawn from the artwork, letterboxed on the artboard backing so any shape fits the box. */
export function RegionCrop({ artwork, brief, rect, widthPx, heightPx, label }: RegionCropProps) {
  return (
    <div className={styles.crop} style={{ width: widthPx, height: heightPx }}>
      {artwork ? (
        <ArtworkCanvas
          artwork={artwork}
          brief={brief}
          crop={rect}
          displayWidthPx={thumbWidthFor(rect, { widthPx, heightPx })}
          label={label}
        />
      ) : null}
    </div>
  );
}
