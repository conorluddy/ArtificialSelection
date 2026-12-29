import { useRef } from "react";
import type { Attachment } from "../../domain/studio.types";
import styles from "./Inspect.module.css";

// The images beside a note in the region popover: their thumbnails, the button that adds one, and what is said
// while one is being added or when it was refused.

// === PUBLIC API ===

/** What a file chooser offers; the server decides from the bytes. */
export const IMAGE_FILE_TYPES = "image/png,image/jpeg,image/webp";

export interface NoteImageListProps {
  images: readonly Attachment[];
  /** Names the note, e.g. "note on Typography". */
  noteName: string;
  /** Left out, the images are shown without a way to remove them. */
  onRemove?: ((file: string) => void) | undefined;
}

/** A thumbnail of each image on a note; each opens at full size in a new tab. */
export function NoteImageList({ images, noteName, onRemove }: NoteImageListProps) {
  if (images.length === 0) {
    return null;
  }
  return (
    <ul className={styles.noteImages} aria-label={`Images on ${noteName}`}>
      {images.map((image, index) => (
        <li key={image.file} className={styles.noteImage}>
          <a href={image.imageUrl} target="_blank" rel="noreferrer">
            <img
              src={image.imageUrl}
              alt={`Reference ${index + 1} on ${noteName}`}
              width={image.widthPx}
              height={image.heightPx}
            />
          </a>
          {onRemove ? (
            <button
              type="button"
              className={styles.noteImageRemove}
              aria-label={`Remove image ${index + 1} from ${noteName}`}
              onClick={() => onRemove(image.file)}
            >
              <span aria-hidden="true">×</span>
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export interface ImageButtonProps {
  /** Names the note, e.g. "note on Typography". */
  noteName: string;
  onPick: (files: File[]) => void;
}

/** "+ IMAGE": chooses image files for a note. The route for a keyboard or a touch screen; paste and drop are the others. */
export function ImageButton({ noteName, onPick }: ImageButtonProps) {
  const chooser = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className={styles.textAction}
        aria-label={`Add image to ${noteName}`}
        onClick={() => chooser.current?.click()}
      >
        + IMAGE
      </button>
      <input
        ref={chooser}
        type="file"
        hidden
        multiple
        accept={IMAGE_FILE_TYPES}
        aria-label={`Image file for ${noteName}`}
        onChange={(event) => {
          onPick([...(event.target.files ?? [])]);
          // So choosing the same file again is still a change.
          event.target.value = "";
        }}
      />
    </>
  );
}

/** Beside the note: an image on its way, or why the last one was refused. */
export function NoteImageStatus({ isUploading, fault }: { isUploading: boolean; fault: string | null }) {
  if (fault) {
    return (
      <p className={styles.imageStatus} role="alert">
        Image not added. {fault}
      </p>
    );
  }
  return isUploading ? (
    <p className={styles.imageStatus} role="status">
      Adding image…
    </p>
  ) : null;
}

/** The image files in a paste; anything else in the clipboard is left to the text field. */
export function pastedImages(clipboard: DataTransfer): File[] {
  return [...clipboard.files].filter((file) => file.type.startsWith("image/"));
}
