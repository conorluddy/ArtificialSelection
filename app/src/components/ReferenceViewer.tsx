import { Button, Segmented } from "@ui";
import { useState } from "react";
import styles from "./ReferenceViewer.module.css";
import { useModalDialog } from "./useModalDialog";

// === TYPES ===

type ZoomMode = "fit" | "actual";

export interface ReferenceViewerProps {
  imageUrl: string;
  /** What the image is, for screen readers. */
  label: string;
  /** Shown in the bar above the image. */
  title: string;
  onClose(): void;
}

// === PUBLIC API ===

/**
 * One reference over the page, at Fit or at 100%, as a variant is on the inspect screen. A modal dialog, so
 * focus stays inside it, Escape closes it and focus goes back to what opened it.
 */
export function ReferenceViewer({ imageUrl, label, title, onClose }: ReferenceViewerProps) {
  const dialogRef = useModalDialog();
  const [zoomMode, setZoomMode] = useState<ZoomMode>("fit");

  return (
    <dialog
      ref={dialogRef}
      className={styles.viewer}
      aria-label={`${title} at full size`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className={styles.bar}>
        <span className={styles.title}>{title}</span>
        <Segmented
          aria-label="Zoom"
          options={ZOOM_OPTIONS}
          value={zoomMode}
          onValueChange={(value) => setZoomMode(value === "actual" ? "actual" : "fit")}
        />
        <Button variant="secondary" onClick={onClose}>
          CLOSE
        </Button>
      </div>
      <div className={styles.stage} data-zoom={zoomMode}>
        <img className={styles.image} src={imageUrl} alt={label} />
      </div>
    </dialog>
  );
}

// === PRIVATE HELPERS ===

const ZOOM_OPTIONS = [
  { value: "fit", label: "FIT" },
  { value: "actual", label: "100%" },
];
