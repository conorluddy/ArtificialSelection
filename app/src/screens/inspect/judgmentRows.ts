import { MAX_ATTACHMENTS_PER_JUDGMENT } from "@session/contract";
import { type CategoryId, createId, type JudgmentId } from "../../domain/ids";
import { fail, type Result, succeed } from "../../domain/result";
import type { Attachment, Category, Judgment } from "../../domain/studio.types";
import type { NewJudgment } from "../../session/repository.types";
import type { ImageTarget } from "./useNoteImages";

// Which judgment each category row in the region popover edits. A row edits its category's first judgment
// without a note, or one it already wrote to during this visit (pinned), so adding a note to a row keeps it there.
// Every other judgment on the region is listed separately and edited only on its own.

// === TYPES ===

export type RowPins = ReadonlyMap<CategoryId, JudgmentId>;

export interface PopoverLayout {
  /** The first four active categories in the workspace's order, then the rest behind "All categories". */
  primaryCategories: readonly Category[];
  moreCategories: readonly Category[];
  rowJudgments: ReadonlyMap<CategoryId, Judgment>;
  /** Judgments not shown on a category row: separate notes, extra judgments sharing a category, archived ones. */
  otherJudgments: readonly Judgment[];
}

// === PUBLIC API ===

export const PRIMARY_CATEGORY_COUNT = 4;

export function layoutPopover(
  categories: readonly Category[],
  judgments: readonly Judgment[],
  pins: RowPins,
): PopoverLayout {
  const activeCategories = categories.filter((category) => !category.isArchived);
  const rowJudgments = new Map<CategoryId, Judgment>();
  for (const category of activeCategories) {
    const judgment = rowJudgmentFor(category.id, judgments, pins);
    if (judgment) {
      rowJudgments.set(category.id, judgment);
    }
  }
  const rowJudgmentIds = new Set([...rowJudgments.values()].map((judgment) => judgment.id));
  return {
    primaryCategories: activeCategories.slice(0, PRIMARY_CATEGORY_COUNT),
    moreCategories: activeCategories.slice(PRIMARY_CATEGORY_COUNT),
    rowJudgments,
    otherJudgments: judgments.filter((judgment) => !rowJudgmentIds.has(judgment.id)),
  };
}

/** The fields of a judgment the popover edits, without its region. */
export type JudgmentEdit = Omit<NewJudgment, "regionId">;

/** Nothing left to keep: no rating, no note and no image. Such a judgment is deleted, not saved. */
export function isEmptyJudgment(judgment: Pick<Judgment, "rating" | "note" | "attachments">): boolean {
  return judgment.rating === 0 && !judgment.note && judgment.attachments.length === 0;
}

/**
 * The save that puts `image` on the judgment of a category row or of another row, read from the judgments as
 * they are now. A category row without a judgment gets a new one, which the caller pins to the row.
 */
export function judgmentWithImage(
  target: Exclude<ImageTarget, { kind: "separate" }>,
  image: Attachment,
  layout: PopoverLayout,
  judgments: readonly Judgment[],
  pins: RowPins,
): Result<JudgmentEdit> {
  const existing =
    target.kind === "category"
      ? layout.rowJudgments.get(target.categoryId)
      : judgments.find((judgment) => judgment.id === target.judgmentId);
  if (!existing && target.kind === "judgment") {
    return fail("not-found", "That judgment is no longer on the region. Attach the image to another note.");
  }
  const attachments = existing?.attachments ?? [];
  if (attachments.length >= MAX_ATTACHMENTS_PER_JUDGMENT) {
    return fail(
      "invalid-input",
      `A note holds at most ${MAX_ATTACHMENTS_PER_JUDGMENT} images. Remove one before adding another.`,
    );
  }
  const categoryId = target.kind === "category" ? target.categoryId : (existing?.categoryId ?? null);
  return succeed({
    id: existing?.id ?? (categoryId ? pins.get(categoryId) : undefined) ?? createId<JudgmentId>(),
    categoryId,
    rating: existing?.rating ?? 0,
    note: existing?.note ?? null,
    attachments: [...attachments, image],
  });
}

// === PRIVATE HELPERS ===

function rowJudgmentFor(
  categoryId: CategoryId,
  judgments: readonly Judgment[],
  pins: RowPins,
): Judgment | undefined {
  const pinnedId = pins.get(categoryId);
  const pinned = pinnedId ? judgments.find((judgment) => judgment.id === pinnedId) : undefined;
  if (pinned) {
    return pinned;
  }
  return judgments.find((judgment) => judgment.categoryId === categoryId && judgment.note === null);
}
