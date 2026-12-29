import { Button, Chip, JudgmentRow, type Rating, StarRating } from "@ui";
import { useRef, useState } from "react";
import type { CategoryId } from "../../domain/ids";
import type { Attachment, Category, Judgment } from "../../domain/studio.types";
import styles from "./Inspect.module.css";
import { NoteEditor, useRunOnUnmount } from "./NoteEditor";
import { NoteField } from "./NoteField";
import { ImageButton, NoteImageList, NoteImageStatus } from "./NoteImages";
import { NoteText } from "./NoteText";
import { IMAGE_TARGET_ATTRIBUTE } from "./useNoteImages";

// The pieces of the region popover: a row per category, other judgments, a separate note and the legend.

// === PUBLIC API ===

/** The images side of one note: where a drop on it goes, what is happening to it, and how to add or remove one. */
export interface NoteImageControls {
  /** Marks the element as this note's drop target. */
  targetKey: string;
  /** A dragged file is over this note. */
  isDropHover: boolean;
  /** The round is judged or rendering: images are shown, and none can be added or removed. */
  isLocked: boolean;
  isUploading: boolean;
  /** Why the last image was not added to this note, or null. */
  fault: string | null;
  onAttach: (files: File[]) => void;
  onRemove: (file: string) => void;
}

export interface CategoryRowProps {
  category: Category;
  judgment: Judgment | undefined;
  images: NoteImageControls;
  onRate: (rating: Rating) => void;
  /** An empty note removes it. */
  onSaveNote: (note: string) => void;
}

/** One category's stars, saved on tap. A note or an image added here qualifies this row's rating. */
export function CategoryRow({ category, judgment, images, onRate, onSaveNote }: CategoryRowProps) {
  const rating = judgment?.rating ?? 0;
  const noteName = `note on ${category.name}`;
  return (
    <div className={styles.popoverRow} {...dropTargetAttributes(images)}>
      <JudgmentRow
        category={category.name}
        rating={rating}
        note={judgment?.note ? <NoteText note={judgment.note} /> : undefined}
        isActive={rating !== 0}
        onRatingChange={onRate}
        onClear={() => onRate(0)}
      />
      <RowImages images={judgment?.attachments ?? []} noteName={noteName} controls={images} />
      <div className={styles.rowTools}>
        <NoteEditor
          note={judgment?.note ?? null}
          subject={category.name}
          onSave={onSaveNote}
          onPasteImages={images.onAttach}
        />
        {images.isLocked ? null : <ImageButton noteName={noteName} onPick={images.onAttach} />}
      </div>
    </div>
  );
}

export interface OtherJudgmentRowProps {
  judgment: Judgment;
  categoryName: string | undefined;
  images: NoteImageControls;
  onRate: (rating: Rating) => void;
  onSaveNote: (note: string) => void;
  onDelete: () => void;
}

/** A judgment not on a category row, e.g. a separate note. Editing it touches only it. */
export function OtherJudgmentRow({
  judgment,
  categoryName,
  images,
  onRate,
  onSaveNote,
  onDelete,
}: OtherJudgmentRowProps) {
  const subject = categoryName ?? "No category";
  const noteName = `note on ${subject}`;
  return (
    <div className={styles.popoverRow} {...dropTargetAttributes(images)}>
      <JudgmentRow
        category={categoryName}
        rating={judgment.rating}
        note={judgment.note ? <NoteText note={judgment.note} /> : undefined}
        isActive={judgment.rating !== 0}
        onRatingChange={onRate}
        onClear={() => onRate(0)}
      />
      <RowImages images={judgment.attachments} noteName={noteName} controls={images} />
      <div className={styles.rowActions}>
        <NoteEditor
          note={judgment.note}
          subject={subject}
          onSave={onSaveNote}
          onPasteImages={images.onAttach}
        />
        {images.isLocked ? null : <ImageButton noteName={noteName} onPick={images.onAttach} />}
        <button
          type="button"
          className={styles.textAction}
          aria-label={`Delete judgment: ${subject}`}
          onClick={onDelete}
        >
          DELETE
        </button>
      </div>
    </div>
  );
}

export interface SeparateNoteValue {
  categoryId: CategoryId | null;
  rating: Rating;
  note: string;
  attachments: readonly Attachment[];
}

export interface SeparateNoteFormProps {
  categories: readonly Category[];
  /** Images already stored for this note; they are named on the judgment when it is saved. */
  attachments: readonly Attachment[];
  images: NoteImageControls;
  onSave: (value: SeparateNoteValue) => void;
  onCancel: () => void;
}

/**
 * "+ Add note": a new judgment with its own optional category and rating. Closing the popover or leaving the screen
 * with something entered saves it; only CANCEL discards it.
 */
export function SeparateNoteForm({
  categories,
  attachments,
  images,
  onSave,
  onCancel,
}: SeparateNoteFormProps) {
  const [categoryId, setCategoryId] = useState<CategoryId | null>(null);
  const [rating, setRating] = useState<Rating>(0);
  const [note, setNote] = useState("");
  const canSave = rating !== 0 || note.trim() !== "" || attachments.length > 0;
  const pendingSave = useRef<(() => void) | null>(null);
  // Once SAVE NOTE or CANCEL is pressed, a re-render before unmount must not re-arm the save-on-close (#333).
  const isFinished = useRef(false);
  const save = () => onSave({ categoryId, rating, note: note.trim(), attachments });
  pendingSave.current = canSave && !isFinished.current ? save : null;
  useRunOnUnmount(pendingSave);
  const finish = (action: () => void) => {
    isFinished.current = true;
    pendingSave.current = null;
    action();
  };
  return (
    <section className={styles.separateNote} aria-label="Separate note" {...dropTargetAttributes(images)}>
      <h3 className={styles.sectionLabel}>SEPARATE NOTE</h3>
      <fieldset className={styles.chips} aria-label="Category for this note">
        <Chip isSelected={categoryId === null} onClick={() => setCategoryId(null)}>
          NONE
        </Chip>
        {categories.map((category) => (
          <Chip
            key={category.id}
            isSelected={categoryId === category.id}
            onClick={() => setCategoryId(category.id)}
          >
            {category.name.toUpperCase()}
          </Chip>
        ))}
      </fieldset>
      <StarRating value={rating} onRatingChange={setRating} density="list" label="Rating for this note" />
      <NoteField label="Note" value={note} onValueChange={setNote} onPasteImages={images.onAttach} />
      <RowImages images={attachments} noteName="separate note" controls={images} />
      <div className={styles.rowActions}>
        <span className={styles.rowActionsStart}>
          <ImageButton noteName="separate note" onPick={images.onAttach} />
        </span>
        <Button variant="text" onClick={() => finish(onCancel)}>
          CANCEL
        </Button>
        <Button variant="secondary" disabled={!canSave} onClick={() => finish(save)}>
          SAVE NOTE
        </Button>
      </div>
    </section>
  );
}

/** What each rating means and what the agent does with it. */
export function RatingLegend() {
  return (
    <table className={styles.legend}>
      <caption className="sel-visually-hidden">What ratings mean</caption>
      <thead>
        <tr>
          <th scope="col">RATING</th>
          <th scope="col">MEANS</th>
          <th scope="col">AGENT WILL</th>
        </tr>
      </thead>
      <tbody>
        {LEGEND_ROWS.map(([rating, meaning, use]) => (
          <tr key={rating}>
            <th scope="row">{rating}</th>
            <td>{meaning}</td>
            <td>{use}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// === PRIVATE HELPERS ===

const LEGEND_ROWS: ReadonlyArray<readonly [string, string, string]> = [
  ["○ Unrated", "Collected for later", "Context only"],
  ["− 1–2 ★", "Negative", "Avoid the treatment"],
  ["■ 3 ★", "Neutral", "Comparison context"],
  ["+ 4–5 ★", "Positive", "Draw on the treatment"],
];

function dropTargetAttributes(controls: NoteImageControls) {
  return {
    [IMAGE_TARGET_ATTRIBUTE]: controls.targetKey,
    "data-drop-hover": controls.isDropHover || undefined,
  };
}

/** A note's thumbnails, then what is happening to an image on its way. */
function RowImages({
  images,
  noteName,
  controls,
}: {
  images: readonly Attachment[];
  noteName: string;
  controls: NoteImageControls;
}) {
  return (
    <>
      <NoteImageList
        images={images}
        noteName={noteName}
        onRemove={controls.isLocked ? undefined : controls.onRemove}
      />
      <NoteImageStatus isUploading={controls.isUploading} fault={controls.fault} />
    </>
  );
}
