import { Button } from "@ui";
import { type FocusEvent, useEffect, useRef, useState } from "react";
import styles from "./Inspect.module.css";
import { NoteField } from "./NoteField";

// === PUBLIC API ===

export interface NoteEditorProps {
  note: string | null;
  subject: string;
  onSave: (note: string) => void;
  /** Images pasted while the note is being written. */
  onPasteImages?: ((files: File[]) => void) | undefined;
}

/**
 * A note being written is never lost silently: leaving the field, closing the popover or leaving the screen saves a
 * changed, non-empty draft. CANCEL discards it; removing a note takes an explicit REMOVE NOTE.
 */
export function NoteEditor({ note, subject, onSave, onPasteImages }: NoteEditorProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const lastSaved = useRef(note ?? "");
  const pendingSave = useRef<(() => void) | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const saveDraft = (text: string) => {
    const trimmed = text.trim();
    if (trimmed === "" || trimmed === lastSaved.current) {
      return;
    }
    lastSaved.current = trimmed;
    onSave(trimmed);
  };
  pendingSave.current = draft === null ? null : () => saveDraft(draft);
  useRunOnUnmount(pendingSave);

  if (draft === null) {
    return (
      <button
        type="button"
        className={styles.textAction}
        aria-label={`${note ? "Edit" : "Add"} note on ${subject}`}
        onClick={() => {
          lastSaved.current = note ?? "";
          setDraft(note ?? "");
        }}
      >
        {note ? "EDIT NOTE" : "+ NOTE"}
      </button>
    );
  }
  const saveWhenFocusLeaves = (event: FocusEvent<HTMLTextAreaElement>) => {
    // SAVE NOTE and CANCEL take focus from the field and decide for themselves.
    if (!editorRef.current?.contains(event.relatedTarget as Node | null)) {
      saveDraft(draft);
    }
  };
  return (
    <div ref={editorRef} className={styles.noteEditor}>
      <NoteField
        label={`Note on ${subject}`}
        value={draft}
        onValueChange={setDraft}
        onBlur={saveWhenFocusLeaves}
        onPasteImages={onPasteImages}
      />
      <div className={styles.rowActions}>
        <Button
          variant="text"
          onClick={() => {
            pendingSave.current = null;
            setDraft(null);
          }}
        >
          CANCEL
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            const trimmed = draft.trim();
            lastSaved.current = trimmed;
            onSave(trimmed);
            setDraft(null);
          }}
        >
          {draft.trim() === "" && note ? "REMOVE NOTE" : "SAVE NOTE"}
        </Button>
      </div>
    </div>
  );
}

/**
 * Calls the ref's latest function, if any, once the component has unmounted for good. In development React
 * unmounts and remounts every component once as it first appears; that is not the person leaving, so the call
 * waits a moment and is dropped when the component is back.
 */
export function useRunOnUnmount(pending: { current: (() => void) | null }) {
  // Counts mounts. A cleanup acts only if no mount has followed it, however late its turn comes.
  const mountCount = useRef(0);
  useEffect(() => {
    mountCount.current += 1;
    const thisMount = mountCount.current;
    return () => {
      queueMicrotask(() => {
        if (mountCount.current === thisMount) {
          pending.current?.();
        }
      });
    };
  }, [pending]);
}
