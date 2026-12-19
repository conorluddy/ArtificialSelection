import type { CategoryId, JudgmentId } from "../../domain/ids";
import type { Category, Judgment } from "../../domain/studio.types";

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
