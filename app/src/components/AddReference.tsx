import { Button, Segmented, Textarea } from "@ui";
import { type DragEvent, useEffect, useRef, useState } from "react";
import type { Reference } from "../domain/studio.types";
import { useStudioMutation } from "../services/useStudioMutation";
import { IS_STATIC_SITE } from "../session/defaultSessionClient";
import { ROLE_OPTIONS } from "./ReferenceCard";
import styles from "./References.module.css";

// === PUBLIC API ===

export interface AddReferenceProps {
  /** The image was already a reference of the session: its id, so the list can mark it. Null clears the mark. */
  onAlreadyAdded(referenceId: string | null): void;
}

/**
 * Adds an image as a reference of the session: dropped here, pasted anywhere on the page, or chosen with the
 * button. Each waits for a role and a note before it is saved. Several at once are taken one after another.
 */
export function AddReference({ onAlreadyAdded }: AddReferenceProps) {
  const [queue, setQueue] = useState<readonly File[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [existing, setExisting] = useState<Reference | null>(null);
  const restore = useStudioMutation();
  const chooser = useRef<HTMLInputElement>(null);
  const current = queue[0];

  const take = (files: readonly File[]) => {
    if (files.length > 0) {
      setExisting(null);
      onAlreadyAdded(null);
      setQueue((waiting) => [...waiting, ...files]);
    }
  };
  // The latest `take`, for the paste listener, which is attached once.
  const takeRef = useRef(take);
  takeRef.current = take;

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const images = [...(event.clipboardData?.files ?? [])].filter((file) => file.type.startsWith("image/"));
      if (images.length > 0) {
        event.preventDefault();
        takeRef.current(images);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  const showTarget = (event: DragEvent<HTMLElement>) => {
    if (event.dataTransfer.types.includes("Files")) {
      // Without this the browser opens the file in place of the page.
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setIsDragOver(true);
    }
  };

  return (
    <section
      className={styles.add}
      aria-label="Add a reference"
      data-drag-over={isDragOver || undefined}
      onDragEnter={showTarget}
      onDragOver={showTarget}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsDragOver(false);
        }
      }}
      onDrop={(event) => {
        if (event.dataTransfer.types.includes("Files")) {
          event.preventDefault();
          setIsDragOver(false);
          take([...event.dataTransfer.files]);
        }
      }}
    >
      {current ? (
        <PendingReference
          // A new form for each file, so one draft never leaks into the next.
          key={`${current.name}:${current.size}:${current.lastModified}:${queue.length}`}
          file={current}
          waitingCount={queue.length - 1}
          onDone={(added) => {
            setQueue((waiting) => waiting.slice(1));
            if (added && !added.isNew) {
              setExisting(added.reference);
              onAlreadyAdded(added.reference.id);
            }
          }}
        />
      ) : (
        <div className={styles.addPrompt}>
          <Button variant="secondary" onClick={() => chooser.current?.click()}>
            ADD A REFERENCE
          </Button>
          <p className={styles.addHint}>
            Choose an image, drop one here, or paste one. PNG, JPEG or WebP, up to 10 MB.{" "}
            {IS_STATIC_SITE
              ? "In this demo, changes stay in this tab."
              : "The agent is told before it renders the next round."}
          </p>
          <input
            ref={chooser}
            type="file"
            hidden
            multiple
            accept="image/png,image/jpeg,image/webp"
            aria-label="Image file for a new reference"
            onChange={(event) => {
              take([...(event.target.files ?? [])]);
              // So choosing the same file again is still a change.
              event.target.value = "";
            }}
          />
        </div>
      )}
      {existing ? (
        <p className={styles.addStatus} role="status">
          That image is already a reference: {existing.id}.{" "}
          {existing.isRetired ? "It is retired. " : "Nothing new was stored."}
          {existing.isRetired ? (
            <Button
              variant="text"
              disabled={restore.state.status === "saving"}
              onClick={async () => {
                const restored = await restore.run((repository) =>
                  repository.updateReference(existing.id, {
                    role: existing.role,
                    note: existing.note,
                    isRetired: false,
                  }),
                );
                if (restored.ok) {
                  setExisting(null);
                }
              }}
            >
              RESTORE IT
            </Button>
          ) : null}
        </p>
      ) : null}
    </section>
  );
}

// === PRIVATE HELPERS ===

interface PendingReferenceProps {
  file: File;
  /** How many more files wait behind this one. */
  waitingCount: number;
  /** Called when this file is dealt with: what was added, or null when the person cancelled it. */
  onDone(added: { reference: Reference; isNew: boolean } | null): void;
}

/** One image before it is saved: a preview, the role (guide unless changed) and the person's note. */
function PendingReference({ file, waitingCount, onDone }: PendingReferenceProps) {
  const mutation = useStudioMutation();
  const [note, setNote] = useState("");
  const [role, setRole] = useState<Reference["role"]>("guide");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  // Made and revoked in one effect, so an effect that runs twice (StrictMode) never leaves a revoked address in use.
  useEffect(() => {
    if (typeof URL.createObjectURL !== "function") {
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const isSaving = mutation.state.status === "saving";
  // A pasted image arrives as "image.png", which says nothing about it.
  const fileName = file.name && file.name !== "image.png" ? file.name : null;

  async function add() {
    const added = await mutation.run((repository) => repository.addReference(file, fileName, { role, note }));
    if (added.ok) {
      onDone(added.value.data);
    }
  }

  return (
    <form
      className={styles.pending}
      aria-label="New reference"
      onSubmit={(event) => {
        event.preventDefault();
        void add();
      }}
    >
      {previewUrl ? (
        <img className={styles.pendingImage} src={previewUrl} alt="Preview of the new reference" />
      ) : null}
      <div className={styles.details}>
        <p className={styles.label}>
          {fileName ?? "PASTED IMAGE"}
          {waitingCount > 0 ? ` · ${waitingCount} MORE AFTER THIS` : ""}
        </p>
        <Textarea
          label="Your note"
          hint="What about it matters, in your own words."
          value={note}
          onValueChange={setNote}
          rows={3}
          autoFocus
        />
        <Segmented
          aria-label="Role"
          options={ROLE_OPTIONS}
          value={role}
          onValueChange={(value) => setRole(value === "fixed" ? "fixed" : "guide")}
        />
        <p className={styles.label}>
          {role === "fixed" ? "APPEARS UNALTERED IN EVERY VARIANT" : "STEERS THE LOOK"}
        </p>
        <div className={styles.actions}>
          <Button type="submit" disabled={isSaving}>
            {isSaving ? "ADDING…" : "ADD REFERENCE"}
          </Button>
          <Button type="button" variant="text" onClick={() => onDone(null)}>
            CANCEL
          </Button>
        </div>
        {mutation.state.status === "failed" ? (
          <p className={styles.fault} role="alert">
            Not added. {mutation.state.error.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
