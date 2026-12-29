import { Textarea } from "@ui";
import { type FocusEvent, type SyntheticEvent, useRef } from "react";
import styles from "./Inspect.module.css";
import { pastedImages } from "./NoteImages";
import { insertNoteColour } from "./noteColours";

// === PUBLIC API ===

export const NOTE_MAX_LENGTH = 600;

export interface NoteFieldProps {
  /** Names the field, e.g. "Note on Typography". */
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: (event: FocusEvent<HTMLTextAreaElement>) => void;
  /** Called with the images in a paste, e.g. a screenshot; pasted text still goes into the note. */
  onPasteImages?: ((files: File[]) => void) | undefined;
}

/**
 * The text of a note, with a swatch in its corner that puts an exact colour into it as a hex code. An image
 * pasted here is handed on to be attached to the note.
 */
export function NoteField({ label, value, onValueChange, onBlur, onPasteImages }: NoteFieldProps) {
  // Where the cursor was when the text last had it. Opening the colour picker takes focus away.
  const selection = useRef<TextRange | null>(null);
  // The picker reports every colour passed over while it is open: the first lands at the cursor, the rest replace it.
  const picked = useRef<TextRange | null>(null);
  const rememberSelection = (event: SyntheticEvent<HTMLTextAreaElement>) => {
    selection.current = { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd };
  };
  const insertColour = (colour: string) => {
    const at = picked.current ?? selection.current ?? { start: value.length, end: value.length };
    const inserted = insertNoteColour(value, colour, at, NOTE_MAX_LENGTH);
    if (!inserted) {
      return;
    }
    picked.current = { start: inserted.start, end: inserted.end };
    selection.current = { start: inserted.end, end: inserted.end };
    onValueChange(inserted.note);
  };
  return (
    <div className={styles.noteField}>
      <Textarea
        label={label}
        rows={2}
        value={value}
        maxLength={NOTE_MAX_LENGTH}
        onValueChange={(text) => {
          picked.current = null;
          onValueChange(text);
        }}
        onSelect={rememberSelection}
        onPaste={(event) => {
          const images = pastedImages(event.clipboardData);
          if (onPasteImages && images.length > 0) {
            event.preventDefault();
            onPasteImages(images);
          }
        }}
        onBlur={(event) => {
          rememberSelection(event);
          onBlur?.(event);
        }}
      />
      <label className={styles.colourPick} title="Insert a colour">
        <span aria-hidden="true">COLOUR</span>
        <input
          type="color"
          aria-label={`Insert a colour: ${label}`}
          onClick={() => {
            picked.current = null;
          }}
          onChange={(event) => insertColour(event.target.value)}
        />
      </label>
    </div>
  );
}

// === PRIVATE HELPERS ===

interface TextRange {
  start: number;
  end: number;
}
