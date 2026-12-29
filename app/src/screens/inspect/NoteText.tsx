import styles from "./Inspect.module.css";
import { splitNoteColours } from "./noteColours";

// === PUBLIC API ===

/** A note as the person wrote it, with a chip of its colour before each hex code. */
export function NoteText({ note }: { note: string }) {
  return (
    <>
      {splitNoteColours(note).map((segment, index) =>
        segment.colour ? (
          // The segments of one note never reorder, so the index is a stable key.
          // biome-ignore lint/suspicious/noArrayIndexKey: see above
          <span key={index} className={styles.noteColour}>
            <span
              className={styles.colourChip}
              style={{ background: segment.colour }}
              data-colour={segment.colour.toUpperCase()}
              aria-hidden="true"
            />
            {segment.text}
          </span>
        ) : (
          segment.text
        ),
      )}
    </>
  );
}
