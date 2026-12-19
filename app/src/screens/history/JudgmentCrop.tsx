import { CropThumb } from "@ui";
import { ArtworkCanvas } from "../../components/ArtworkCanvas";
import type { Brief, RegionRect, Variant } from "../../domain/studio.types";
import { variantLabel } from "./roundsWithVariants";

// === PUBLIC API ===

export interface JudgmentCropProps {
  /** Undefined when the variant no longer exists. */
  variant: Variant | undefined;
  /** Undefined when the source round no longer exists. */
  brief: Brief | undefined;
  rect: RegionRect;
  widthPx?: number;
}

/** The marked detail itself when its design and brief are known, otherwise a hatched placeholder of the same proportions. */
export function JudgmentCrop({ variant, brief, rect, widthPx = 72 }: JudgmentCropProps) {
  if (variant && brief) {
    return (
      <ArtworkCanvas
        artwork={variant.artwork}
        brief={brief}
        displayWidthPx={widthPx}
        crop={rect}
        label={`Crop from ${variantLabel(variant)}`}
      />
    );
  }
  return (
    <CropThumb isHatched widthPx={widthPx} heightPx={Math.round((widthPx * rect.heightPx) / rect.widthPx)} />
  );
}
