import type { CategoryId } from "../../domain/ids";
import type { Category, Judgment, Round } from "../../domain/studio.types";

// === TYPES ===

export interface GuidanceSnapshot {
  roundId: string;
  roundNumber: number;
  /** The wording that round actually supplied to the generator. */
  guidance: string;
}

// === PUBLIC API ===

/** A name is required and unique, ignoring case, among the other active categories. */
export function validateCategoryName(
  name: string,
  categories: readonly Category[],
  editingId: CategoryId | null,
): string | null {
  const trimmedName = name.trim();
  if (trimmedName === "") {
    return "Give the category a name.";
  }
  const duplicate = categories.some(
    (category) =>
      !category.isArchived &&
      category.id !== editingId &&
      category.name.trim().toLowerCase() === trimmedName.toLowerCase(),
  );
  return duplicate ? `“${trimmedName}” is already a category. Choose a different name.` : null;
}

/** Moves one id by `offset` places, staying put at either end. */
export function moveCategory(
  order: readonly CategoryId[],
  id: CategoryId,
  offset: number,
): readonly CategoryId[] {
  const from = order.indexOf(id);
  const to = from + offset;
  if (from === -1 || to < 0 || to >= order.length) {
    return order;
  }
  const next = [...order];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/** Newest round first; one entry per round, however many of its judgments used the category. */
export function collectGuidanceHistory(
  rounds: readonly Round[],
  category: Pick<Category, "id" | "name">,
): readonly GuidanceSnapshot[] {
  // Another browser may have sent the same category under another ID; the name still identifies it.
  const isSameCategory = (snapshot: { id: string; name: string }) =>
    snapshot.id === category.id || snapshot.name.toLowerCase() === category.name.toLowerCase();
  const history: GuidanceSnapshot[] = [];
  for (const round of rounds) {
    const snapshot = round.inputs.selectedJudgments.find(
      (judgment) => judgment.category !== null && isSameCategory(judgment.category),
    )?.category;
    if (snapshot) {
      history.push({ roundId: round.id, roundNumber: round.number, guidance: snapshot.guidance });
    }
  }
  return history.sort((a, b) => b.roundNumber - a.roundNumber);
}

/** Active categories in order; archived ones are listed separately. */
export function splitByArchived(categories: readonly Category[]): {
  active: readonly Category[];
  archived: readonly Category[];
} {
  return {
    active: categories.filter((category) => !category.isArchived),
    archived: categories.filter((category) => category.isArchived),
  };
}

export function countJudgmentsByCategory(judgments: readonly Judgment[]): ReadonlyMap<CategoryId, number> {
  const counts = new Map<CategoryId, number>();
  for (const judgment of judgments) {
    if (judgment.categoryId) {
      counts.set(judgment.categoryId, (counts.get(judgment.categoryId) ?? 0) + 1);
    }
  }
  return counts;
}

/** The full stored order after moving an active category, or null when nothing would change. Archived ones keep to the end. */
export function reorderActive(
  active: readonly Category[],
  archived: readonly Category[],
  id: CategoryId,
  target: { offset: number } | { toIndex: number },
): readonly CategoryId[] | null {
  const activeIds = active.map((category) => category.id);
  const offset = "offset" in target ? target.offset : target.toIndex - activeIds.indexOf(id);
  const reordered = moveCategory(activeIds, id, offset);
  if (reordered.every((value, index) => value === activeIds[index])) {
    return null;
  }
  return [...reordered, ...archived.map((category) => category.id)];
}
