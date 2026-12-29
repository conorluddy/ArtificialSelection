import { MAX_ATTACHMENTS_PER_JUDGMENT } from "@session/contract";
import { type DragEvent, useEffect, useRef, useState } from "react";
import { asId, type CategoryId, type JudgmentId } from "../../domain/ids";
import type { Result } from "../../domain/result";
import type { Attachment } from "../../domain/studio.types";

// Attaching images to notes in the region popover. Paste, drop and the file button all end in `attach`, which
// stores the file and then has the popover name it on a judgment. A file dragged over the popover lands on the
// row under the pointer, or on a new separate note when it is dropped anywhere else.

// === TYPES ===

/** Which note an image is for: a category's row, another judgment's row, or the separate note being written. */
export type ImageTarget =
  | { kind: "category"; categoryId: CategoryId }
  | { kind: "judgment"; judgmentId: JudgmentId }
  | { kind: "separate" };

export interface NoteImagesOptions {
  /** A judged or rendering round takes no images. */
  isLocked: boolean;
  /** How many images the target's note holds now. */
  countFor(target: ImageTarget): number;
  /** Stores the file in the round folder. */
  upload(file: File): Promise<Result<Attachment>>;
  /** Names the stored image on the target's judgment. */
  cite(target: ImageTarget, image: Attachment): Promise<Result<unknown>>;
}

export interface NoteImages {
  /** Key of the note an image is being added to, or null. */
  uploadingKey: string | null;
  /** Why the last image was not added, and to which note. */
  fault: { key: string; message: string } | null;
  attach(target: ImageTarget, files: readonly File[]): void;
  /** Null unless a file is being dragged over the popover; then the key of the row under the pointer, if any. */
  drag: { hoverKey: string | null } | null;
  /** For the popover's root element. */
  dropHandlers: {
    onDragEnter(event: DragEvent<HTMLElement>): void;
    onDragOver(event: DragEvent<HTMLElement>): void;
    onDragLeave(event: DragEvent<HTMLElement>): void;
    onDrop(event: DragEvent<HTMLElement>): void;
  };
}

// === PUBLIC API ===

/** The attribute a row carries so a drop can find the note it landed on. */
export const IMAGE_TARGET_ATTRIBUTE = "data-image-target";

export function imageTargetKey(target: ImageTarget): string {
  if (target.kind === "category") {
    return `category:${target.categoryId}`;
  }
  return target.kind === "judgment" ? `judgment:${target.judgmentId}` : "separate";
}

export function useNoteImages(options: NoteImagesOptions): NoteImages {
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [fault, setFault] = useState<NoteImages["fault"]>(null);
  const [drag, setDrag] = useState<NoteImages["drag"]>(null);
  // One image at a time, each on the judgment as the one before left it, so two dropped together both land.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef(options);
  latest.current = options;

  const attach = (target: ImageTarget, files: readonly File[]) => {
    if (latest.current.isLocked || files.length === 0) {
      return;
    }
    const key = imageTargetKey(target);
    queue.current = queue.current.then(async () => {
      setFault(null);
      setUploadingKey(key);
      for (const file of files) {
        const refusal = await attachOne(latest.current, target, file);
        if (refusal) {
          setFault({ key, message: refusal });
          break;
        }
      }
      setUploadingKey(null);
    });
  };

  const showTarget = (event: DragEvent<HTMLElement>) => {
    if (!isDraggingFiles(event)) {
      return;
    }
    // Without this the browser opens the file in place of the page.
    event.preventDefault();
    if (latest.current.isLocked) {
      event.dataTransfer.dropEffect = "none";
      return;
    }
    event.dataTransfer.dropEffect = "copy";
    const hoverKey = targetKeyUnder(event);
    setDrag((current) => (current?.hoverKey === hoverKey ? current : { hoverKey }));
  };

  return {
    uploadingKey,
    fault,
    attach,
    drag,
    dropHandlers: {
      onDragEnter: showTarget,
      onDragOver: showTarget,
      onDragLeave(event) {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDrag(null);
        }
      },
      onDrop(event) {
        if (!isDraggingFiles(event)) {
          return;
        }
        event.preventDefault();
        setDrag(null);
        attach(targetOfKey(targetKeyUnder(event)), [...event.dataTransfer.files]);
      },
    },
  };
}

/**
 * A file dropped outside the popover is not an image for anything. This stops the browser replacing the page
 * with the file, which would lose whatever was being written.
 */
export function useIgnoreStrayFileDrops(): void {
  useEffect(() => {
    const ignore = (event: globalThis.DragEvent) => {
      if (!event.defaultPrevented && event.dataTransfer?.types.includes("Files")) {
        event.preventDefault();
        event.dataTransfer.dropEffect = "none";
      }
    };
    window.addEventListener("dragover", ignore);
    window.addEventListener("drop", ignore);
    return () => {
      window.removeEventListener("dragover", ignore);
      window.removeEventListener("drop", ignore);
    };
  }, []);
}

// === PRIVATE HELPERS ===

const TOO_MANY = `A note holds at most ${MAX_ATTACHMENTS_PER_JUDGMENT} images. Remove one before adding another.`;

/** Stores one file and names it on the target. Returns why not, or null when it is on the note. */
async function attachOne(
  options: NoteImagesOptions,
  target: ImageTarget,
  file: File,
): Promise<string | null> {
  if (options.countFor(target) >= MAX_ATTACHMENTS_PER_JUDGMENT) {
    return TOO_MANY;
  }
  const stored = await options.upload(file);
  if (!stored.ok) {
    return stored.error.message;
  }
  const cited = await options.cite(target, stored.value);
  return cited.ok ? null : cited.error.message;
}

function isDraggingFiles(event: DragEvent<HTMLElement>): boolean {
  return event.dataTransfer.types.includes("Files");
}

function targetKeyUnder(event: DragEvent<HTMLElement>): string | null {
  const row = (event.target as Element).closest?.(`[${IMAGE_TARGET_ATTRIBUTE}]`);
  return row?.getAttribute(IMAGE_TARGET_ATTRIBUTE) ?? null;
}

/** A drop that missed every row starts a separate note. */
function targetOfKey(key: string | null): ImageTarget {
  if (key?.startsWith("category:")) {
    return { kind: "category", categoryId: asId<CategoryId>(key.slice("category:".length)) };
  }
  if (key?.startsWith("judgment:")) {
    return { kind: "judgment", judgmentId: asId<JudgmentId>(key.slice("judgment:".length)) };
  }
  return { kind: "separate" };
}
