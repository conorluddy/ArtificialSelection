import { asId, type CategoryId, type WorkspaceId } from "../domain/ids";
import type { Category } from "../domain/studio.types";

// The person's categories live in the session folder (categories.json). Before contract 1.1.0 they lived in
// this browser's local storage, keyed by session. This file reads a list an older page left there, so it can be
// shown and then carried into the folder on the person's next category change. Nothing writes local storage.

// === TYPES ===

/** Where an older page kept the list: localStorage in the app, a Map in tests. */
export type KeyValueStorage = Pick<Storage, "getItem">;

// === PUBLIC API ===

/** The list an older page stored for this session, in the person's order; null when there is none it can read. */
export function readLegacyCategoryList(
  sessionId: WorkspaceId,
  storage: KeyValueStorage | null,
): readonly Category[] | null {
  let stored: unknown;
  try {
    stored = JSON.parse(storage?.getItem(`artificialselection:categories:${sessionId}`) ?? "null");
  } catch {
    return null;
  }
  if (!isLegacyList(stored)) {
    return null;
  }
  const categories = stored.categories.map(
    ({ id, name, guidance, isArchived }): Category => ({
      id: asId<CategoryId>(id),
      workspaceId: sessionId,
      name,
      guidance,
      isArchived,
    }),
  );
  const ordered = stored.order.flatMap((id) => categories.find((category) => category.id === id) ?? []);
  return [...ordered, ...categories.filter((category) => !ordered.includes(category))];
}

/** Adds categories that judgments on disk name but the list does not (by ID or name), so their names show. */
export function withCategoriesFromJudgments(
  list: readonly Category[],
  workspaceId: WorkspaceId,
  snapshots: readonly { id: string; name: string; guidance: string }[],
): readonly Category[] {
  const known = new Set<string>(list.flatMap((category) => [category.id, category.name.toLowerCase()]));
  const added: Category[] = [];
  for (const snapshot of snapshots) {
    if (!known.has(snapshot.id) && !known.has(snapshot.name.toLowerCase())) {
      known.add(snapshot.id);
      known.add(snapshot.name.toLowerCase());
      added.push({ ...snapshot, id: asId<CategoryId>(snapshot.id), workspaceId, isArchived: false });
    }
  }
  return added.length === 0 ? list : [...list, ...added];
}

// === PRIVATE HELPERS ===

interface LegacyList {
  categories: { id: string; name: string; guidance: string; isArchived: boolean }[];
  order: string[];
}

function isLegacyList(value: unknown): value is LegacyList {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { categories, order } = value as { categories?: unknown; order?: unknown };
  return (
    Array.isArray(order) &&
    order.every((id) => typeof id === "string") &&
    Array.isArray(categories) &&
    categories.every(
      (category: Partial<LegacyList["categories"][number]> | null) =>
        typeof category?.id === "string" &&
        typeof category.name === "string" &&
        typeof category.guidance === "string" &&
        typeof category.isArchived === "boolean",
    )
  );
}
