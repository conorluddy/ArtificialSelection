import { Button, type Rating } from "@ui";
import { type CSSProperties, forwardRef, useEffect, useRef, useState } from "react";
import { type CategoryId, createId, type JudgmentId } from "../../domain/ids";
import type { Result } from "../../domain/result";
import type { Artwork, Brief, Category, Judgment, Region, Round } from "../../domain/studio.types";
import { useStudioMutation } from "../../services/useStudioMutation";
import type { NewJudgment } from "../../session/repository.types";
import styles from "./Inspect.module.css";
import { regionLabel } from "./InspectCanvas";
import { layoutPopover } from "./judgmentRows";
import { CategoryRow, OtherJudgmentRow, SeparateNoteForm, type SeparateNoteValue } from "./PopoverRows";
import { RegionCrop } from "./RegionCrop";
import { describeRect, type Point } from "./regionGeometry";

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
 */
export const RegionPopover = forwardRef<HTMLDivElement, RegionPopoverProps>(
  function RegionPopover(props, ref) {
    const { region, judgments, categories } = props;
    const { state, run } = useStudioMutation();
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
    const saveJudgment = (input: Omit<NewJudgment, "regionId">) =>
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
      if (existing.note) {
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
      void saveOrClearNote({ id, categoryId, rating: existing?.rating ?? 0, note });
    };

    const saveOrClearNote = (input: Omit<NewJudgment, "regionId">) => {
      if (input.note === "" && input.rating === 0) {
        return deleteJudgment(input.id);
      }
      return saveJudgment({ ...input, note: input.note === "" ? null : input.note });
    };

    const rateOther = (judgment: Judgment, rating: Rating) => {
      if (rating === 0 && !judgment.note) {
        void deleteJudgment(judgment.id);
        return;
      }
      void saveJudgment({ ...editableFields(judgment), rating });
    };

    const saveSeparateNote = async (value: SeparateNoteValue) => {
      const result = await saveJudgment({
        id: createId<JudgmentId>(),
        categoryId: value.categoryId,
        rating: value.rating,
        note: value.note === "" ? null : value.note,
      });
      if (result.ok) {
        setIsAddingNote(false);
      }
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
              disabled={props.lockedReason !== null}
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
        <fieldset className={styles.popoverRows} disabled={props.lockedReason !== null}>
          {shownCategories.map((category) => (
            <CategoryRow
              key={category.id}
              category={category}
              judgment={layout.rowJudgments.get(category.id)}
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
              onRate={(rating) => rateOther(judgment, rating)}
              onSaveNote={(note) => void saveOrClearNote({ ...editableFields(judgment), note })}
              onDelete={() => void deleteJudgment(judgment.id)}
            />
          ))}
        </fieldset>
        {isAddingNote ? (
          <SeparateNoteForm
            categories={activeCategories}
            onSave={(value) => void saveSeparateNote(value)}
            onCancel={() => setIsAddingNote(false)}
          />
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
            <Button
              variant="secondary"
              disabled={props.lockedReason !== null}
              onClick={() => setIsAddingNote(true)}
            >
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

function editableFields(judgment: Judgment): Omit<NewJudgment, "regionId"> {
  return { id: judgment.id, categoryId: judgment.categoryId, rating: judgment.rating, note: judgment.note };
}

/** Custom properties, so a phone-width layout can ignore them and dock the popover as a bottom sheet. */
function popoverStyle(position: Point): CSSProperties {
  return { "--popover-x": `${position.xPx}px`, "--popover-y": `${position.yPx}px` } as CSSProperties;
}
