import { Button, Segmented } from "@ui";
import { useEffect, useRef, useState } from "react";
import styles from "./ReferenceViewer.module.css";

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
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [zoomMode, setZoomMode] = useState<ZoomMode>("fit");

  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement;
    if (dialog && !dialog.open) {
      // No showModal where there is no layout (tests): the dialog is shown in place.
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
    }
    return () => {
      if (opener instanceof HTMLElement) {
        opener.focus();
      }
    };
  }, []);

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
