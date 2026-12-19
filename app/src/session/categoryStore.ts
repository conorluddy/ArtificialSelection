import { asId, type CategoryId, type WorkspaceId } from "../domain/ids";
import type { Category } from "../domain/studio.types";

// The person's categories for a session. The session folder holds only the snapshot each judgment
// carries, so the editable list and its order live in this browser, keyed by session.

// === TYPES ===

export interface CategoryList {
  categories: readonly Category[];
  order: readonly CategoryId[];
}

export interface CategoryStore {
  read(): CategoryList;
  write(list: CategoryList): void;
}

/** Where the list is kept: localStorage in the app, a Map in tests. */
export type KeyValueStorage = Pick<Storage, "getItem" | "setItem">;

// === PUBLIC API ===

/** The four categories every session starts with. */
export const DEFAULT_CATEGORIES: readonly { id: string; name: string; guidance: string }[] = [
  {
    id: "typography",
    name: "Typography",
    guidance: "Look at typeface, scale, weight, line breaks and hierarchy.",
  },
  {
    id: "colour",
    name: "Colour",
    guidance: "Look at palette, contrast, balance and how colour directs attention.",
  },
  {
    id: "spacing",
    name: "Spacing",
    guidance: "Look at margins, alignment, rhythm, density and breathing room.",
  },
  {
    id: "imagery",
    name: "Imagery",
    guidance: "Look at subject, crop, treatment, texture and how it supports the message.",
  },
];

export function createCategoryStore(
  workspaceId: WorkspaceId,
  storage: KeyValueStorage | null,
): CategoryStore {
  const key = `artificialselection:categories:${workspaceId}`;
  let memory: CategoryList | null = null;
  return {
    read() {
      if (memory) {
        return memory;
      }
      memory = parse(readSafely(storage, key)) ?? defaults(workspaceId);
      return memory;
    },
    write(list) {
      memory = list;
      try {
        storage?.setItem(key, JSON.stringify(list));
      } catch {
        // Blocked storage keeps the list for this tab only; categories are a convenience, judgments are not.
      }
    },
  };
}

/** Adds categories that judgments on disk name but this browser has never seen (by ID or name), so their names show. */
export function withCategoriesFromJudgments(
  list: CategoryList,
  workspaceId: WorkspaceId,
  snapshots: readonly { id: string; name: string; guidance: string }[],
): CategoryList {
  const known = new Set<string>(
    list.categories.flatMap((category) => [category.id, category.name.toLowerCase()]),
  );
  const added: Category[] = [];
  for (const snapshot of snapshots) {
    if (!known.has(snapshot.id) && !known.has(snapshot.name.toLowerCase())) {
      known.add(snapshot.id);
      known.add(snapshot.name.toLowerCase());
      added.push({ ...snapshot, id: asId<CategoryId>(snapshot.id), workspaceId, isArchived: false });
    }
  }
  if (added.length === 0) {
    return list;
  }
  return { categories: [...list.categories, ...added], order: [...list.order, ...added.map((c) => c.id)] };
}

// === PRIVATE HELPERS ===

function defaults(workspaceId: WorkspaceId): CategoryList {
  const categories = DEFAULT_CATEGORIES.map(
    (definition): Category => ({
      ...definition,
      id: asId<CategoryId>(definition.id),
      workspaceId,
      isArchived: false,
    }),
  );
  return { categories, order: categories.map((category) => category.id) };
}

function readSafely(storage: KeyValueStorage | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function parse(serialised: string | null): CategoryList | null {
  if (!serialised) {
    return null;
  }
  try {
    const parsed = JSON.parse(serialised) as Partial<CategoryList>;
    return Array.isArray(parsed.categories) && Array.isArray(parsed.order) ? (parsed as CategoryList) : null;
  } catch {
    return null;
  }
}
