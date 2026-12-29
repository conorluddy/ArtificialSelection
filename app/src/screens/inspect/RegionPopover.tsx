import { MAX_ATTACHMENTS_PER_JUDGMENT } from "@session/contract";
import { Button, type Rating } from "@ui";
import { type CSSProperties, forwardRef, useEffect, useRef, useState } from "react";
import { type CategoryId, createId, type JudgmentId } from "../../domain/ids";
import { type Result, succeed } from "../../domain/result";
import type {
  Artwork,
  Attachment,
  Brief,
  Category,
  Judgment,
  Region,
  Round,
} from "../../domain/studio.types";
import { useStudioServices } from "../../services/StudioServices";
import { useStudioMutation } from "../../services/useStudioMutation";
import styles from "./Inspect.module.css";
import { regionLabel } from "./InspectCanvas";
import { isEmptyJudgment, type JudgmentEdit, judgmentWithImage, layoutPopover } from "./judgmentRows";
import {
  CategoryRow,
  type NoteImageControls,
  OtherJudgmentRow,
  SeparateNoteForm,
  type SeparateNoteValue,
} from "./PopoverRows";
import { RegionCrop } from "./RegionCrop";
import { describeRect, type Point } from "./regionGeometry";
import { type ImageTarget, imageTargetKey, useNoteImages } from "./useNoteImages";

// === PUBLIC API ===

export interface RegionPopoverProps {
  region: Region;
  judgments: readonly Judgment[];
  categories: readonly Category[];
  round: Round;
  variantLabel: string;
  artwork: Artwork | null;
  brief: Brief;
  /** Why the rows cannot change, or null when they can. */
  lockedReason: string | null;
  position: Point;
  onRemove: () => void;
  onDone: () => void;
}

/**
 * Rate and note one region. Every tap saves at once. On a locked round it is read-only.
 * Each category row edits only its own judgment, so several judgments can share a category without interfering.
 * An image pasted, dropped or chosen for a note is stored first and then named on that note's judgment.
 */
export const RegionPopover = forwardRef<HTMLDivElement, RegionPopoverProps>(
  function RegionPopover(props, ref) {
    const { region, judgments, categories } = props;
    const { state, run } = useStudioMutation();
    const { repository } = useStudioServices();
    const isLocked = props.lockedReason !== null;
    /** Images stored for the separate note being written; its judgment names them when it is saved. */
    const [separateImages, setSeparateImages] = useState<readonly Attachment[]>([]);
    const pins = useRef(new Map<CategoryId, JudgmentId>());
    const [, setPinRevision] = useState(0);
    const [isShowingAll, setIsShowingAll] = useState(false);
    const [isAddingNote, setIsAddingNote] = useState(false);
    const lastWrite = useRef<(() => Promise<unknown>) | null>(null);
    const headingRef = useRef<HTMLHeadingElement>(null);
    const layout = layoutPopover(categories, judgments, pins.current);
    const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
    const label = regionLabel(region);

    useEffect(() => {
      headingRef.current?.focus();
    }, []);

    const write = (operation: () => Promise<Result<unknown>>) => {
      lastWrite.current = operation;
      return operation();
    };
    const saveJudgment = (input: JudgmentEdit) =>
      write(() => run((repository) => repository.saveJudgment({ ...input, regionId: region.id })));
    const deleteJudgment = (id: JudgmentId) =>
      write(() => run((repository) => repository.deleteJudgment(id)));

    const pinRow = (categoryId: CategoryId, id: JudgmentId | null) => {
      if (id) {
        pins.current.set(categoryId, id);
      } else {
        pins.current.delete(categoryId);
      }
      setPinRevision((revision) => revision + 1);
    };

    const rateRow = (categoryId: CategoryId, rating: Rating) => {
      const existing = layout.rowJudgments.get(categoryId);
      if (rating === 0) {
        clearRow(categoryId, existing);
        return;
      }
      const id = existing?.id ?? pins.current.get(categoryId) ?? createId<JudgmentId>();
      pinRow(categoryId, id);
      void saveJudgment({ id, categoryId, rating, note: existing?.note ?? null });
    };

    const clearRow = (categoryId: CategoryId, existing: Judgment | undefined) => {
      if (!existing) {
        return;
      }
      if (existing.note || existing.attachments.length > 0) {
        void saveJudgment({ ...editableFields(existing), rating: 0 });
        return;
      }
      pinRow(categoryId, null);
      void deleteJudgment(existing.id);
    };

    const saveRowNote = (categoryId: CategoryId, note: string) => {
      const existing = layout.rowJudgments.get(categoryId);
      if (!existing && note === "") {
        return;
      }
      const id = existing?.id ?? createId<JudgmentId>();
      pinRow(categoryId, id);
      void saveOrDelete({
        id,
        categoryId,
        rating: existing?.rating ?? 0,
        note: note === "" ? null : note,
        attachments: existing?.attachments ?? [],
      });
    };

    /** Saves the judgment as edited, or deletes it when the edit left it with no rating, note or image. */
    const saveOrDelete = (edited: JudgmentEdit & Pick<Judgment, "attachments">) =>
      isEmptyJudgment(edited) ? deleteJudgment(edited.id) : saveJudgment(edited);

    const editOther = (judgment: Judgment, edit: Partial<JudgmentEdit>) =>
      void saveOrDelete({ ...editableFields(judgment), ...edit });

    const removeImage = (judgment: Judgment | undefined, file: string) => {
      if (judgment) {
        editOther(judgment, { attachments: judgment.attachments.filter((image) => image.file !== file) });
      }
    };

    /** Names a stored image on its note: the separate note keeps it until saved, a row's judgment is saved now. */
    const citeImage = async (target: ImageTarget, image: Attachment): Promise<Result<unknown>> => {
      if (target.kind === "separate") {
        setSeparateImages((images) =>
          hasImage(images, image) || images.length >= MAX_ATTACHMENTS_PER_JUDGMENT
            ? images
            : [...images, image],
        );
        setIsAddingNote(true);
        return succeed(undefined);
      }
      // Read now, not from this render: an image attached a moment ago is already on the judgment.
      const listed = await repository.listJudgments({ regionId: region.id });
      if (!listed.ok) {
        return listed;
      }
      const edit = judgmentWithImage(
        target,
        image,
        layoutPopover(categories, listed.value, pins.current),
        listed.value,
        pins.current,
      );
      if (!edit.ok) {
        return edit;
      }
      if (target.kind === "category") {
        pinRow(target.categoryId, edit.value.id);
      }
      return saveJudgment(edit.value);
    };

    const noteImages = useNoteImages({
      isLocked,
      countFor: (target) =>
        target.kind === "separate" ? separateImages.length : (judgmentOf(target)?.attachments.length ?? 0),
      upload: (file) => repository.attachImage(region.id, file),
      cite: citeImage,
    });

    const judgmentOf = (target: Exclude<ImageTarget, { kind: "separate" }>) =>
      target.kind === "category"
        ? layout.rowJudgments.get(target.categoryId)
        : judgments.find((judgment) => judgment.id === target.judgmentId);

    const imageControls = (target: ImageTarget): NoteImageControls => {
      const key = imageTargetKey(target);
      return {
        targetKey: key,
        isDropHover: noteImages.drag?.hoverKey === key,
        isLocked,
        isUploading: noteImages.uploadingKey === key,
        fault: noteImages.fault?.key === key ? noteImages.fault.message : null,
        onAttach: (files) => noteImages.attach(target, files),
        onRemove: (file) =>
          target.kind === "separate"
            ? setSeparateImages((images) => images.filter((image) => image.file !== file))
            : removeImage(judgmentOf(target), file),
      };
    };

    const saveSeparateNote = async (value: SeparateNoteValue) => {
      const result = await saveJudgment({
        id: createId<JudgmentId>(),
        categoryId: value.categoryId,
        rating: value.rating,
        note: value.note === "" ? null : value.note,
        attachments: value.attachments,
      });
      if (result.ok) {
        closeSeparateNote();
      }
    };

    const closeSeparateNote = () => {
      setIsAddingNote(false);
      setSeparateImages([]);
    };

    const shownCategories = isShowingAll
      ? [...layout.primaryCategories, ...layout.moreCategories]
      : layout.primaryCategories;
    const activeCategories = [...layout.primaryCategories, ...layout.moreCategories];

    return (
      <div
        ref={ref}
        className={styles.popover}
        role="dialog"
        aria-labelledby={`${region.id}-heading`}
        style={popoverStyle(props.position)}
        data-dragging={noteImages.drag ? true : undefined}
        {...noteImages.dropHandlers}
      >
        <div className={styles.popoverHeader}>
          <RegionCrop
            artwork={props.artwork}
            brief={props.brief}
            rect={region.rect}
            widthPx={94}
            heightPx={40}
            label={`Crop of ${label}`}
          />
          <div className={styles.popoverTitle}>
            <h2 id={`${region.id}-heading`} ref={headingRef} tabIndex={-1} className={styles.popoverHeading}>
              {label} · {props.variantLabel} · R{props.round.number}
            </h2>
            <span className={styles.quiet}>{describeRect(region.rect)}</span>
          </div>
          <div className={styles.popoverAside}>
            <span className={styles.quiet}>{judgments.length} SAVED</span>
            <button
              type="button"
              className={styles.textAction}
              aria-label={`Remove ${label}`}
              aria-keyshortcuts="Delete Backspace"
              disabled={isLocked}
              onClick={props.onRemove}
            >
              REMOVE <span aria-hidden="true">⌫</span>
            </button>
          </div>
        </div>
        {props.lockedReason ? (
          <p className={styles.lockNote} role="note">
            {props.lockedReason}
          </p>
        ) : null}
        <fieldset className={styles.popoverRows} disabled={isLocked}>
          {shownCategories.map((category) => (
            <CategoryRow
              key={category.id}
              category={category}
              judgment={layout.rowJudgments.get(category.id)}
              images={imageControls({ kind: "category", categoryId: category.id })}
              onRate={(rating) => rateRow(category.id, rating)}
              onSaveNote={(note) => saveRowNote(category.id, note)}
            />
          ))}
          {layout.moreCategories.length > 0 ? (
            <button
              type="button"
              className={styles.allCategories}
              aria-expanded={isShowingAll}
              onClick={() => setIsShowingAll((isShown) => !isShown)}
            >
              {isShowingAll
                ? "FEWER CATEGORIES ‹"
                : `ALL CATEGORIES · ${String(activeCategories.length).padStart(2, "0")} ›`}
            </button>
          ) : null}
          {layout.otherJudgments.map((judgment) => (
            <OtherJudgmentRow
              key={judgment.id}
              judgment={judgment}
              categoryName={judgment.categoryId ? categoryNames.get(judgment.categoryId) : undefined}
              images={imageControls({ kind: "judgment", judgmentId: judgment.id })}
              onRate={(rating) => editOther(judgment, { rating })}
              onSaveNote={(note) => editOther(judgment, { note: note === "" ? null : note })}
              onDelete={() => void deleteJudgment(judgment.id)}
            />
          ))}
        </fieldset>
        {isAddingNote ? (
          <SeparateNoteForm
            categories={activeCategories}
            attachments={separateImages}
            images={imageControls({ kind: "separate" })}
            onSave={(value) => void saveSeparateNote(value)}
            onCancel={closeSeparateNote}
          />
        ) : null}
        {noteImages.drag && !isAddingNote ? (
          <p className={styles.dropHint}>
            Drop on a row to add the image to its note, or here for a new note.
          </p>
        ) : null}
        {state.status === "failed" ? (
          <div className={styles.popoverError} role="alert">
            <span>Not saved. {state.error.message}</span>
            <Button variant="text" glyph="↻" onClick={() => void lastWrite.current?.()}>
              RETRY
            </Button>
          </div>
        ) : null}
        <div className={styles.popoverFooter}>
          {isAddingNote ? null : (
            <Button variant="secondary" disabled={isLocked} onClick={() => setIsAddingNote(true)}>
              + Add note
            </Button>
          )}
          <span className={styles.footerHint} aria-live="polite">
            {state.status === "saving"
              ? "Saving…"
              : props.lockedReason
                ? "Read-only."
                : "Saved as you go. Sent to the agent with the round."}
          </span>
          <Button variant="primary" glyph="↵" onClick={props.onDone}>
            Done
          </Button>
        </div>
      </div>
    );
  },
);

// === PRIVATE HELPERS ===

function editableFields(judgment: Judgment): JudgmentEdit & Pick<Judgment, "attachments"> {
  const { id, categoryId, rating, note, attachments } = judgment;
  return { id, categoryId, rating, note, attachments };
}

function hasImage(images: readonly Attachment[], image: Attachment): boolean {
  return images.some((candidate) => candidate.file === image.file);
}

/** Custom properties, so a phone-width layout can ignore them and dock the popover as a bottom sheet. */
function popoverStyle(position: Point): CSSProperties {
  return { "--popover-x": `${position.xPx}px`, "--popover-y": `${position.yPx}px` } as CSSProperties;
}
