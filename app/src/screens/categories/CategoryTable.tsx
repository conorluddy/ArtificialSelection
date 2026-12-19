import { Button } from "@ui";
import { type DragEvent, type KeyboardEvent, useState } from "react";
import type { CategoryId } from "../../domain/ids";
import type { Category } from "../../domain/studio.types";
import styles from "./CategorySettingsScreen.module.css";

// === TYPES ===

export interface CategoryTableProps {
  activeCategories: readonly Category[];
  archivedCategories: readonly Category[];
  judgmentCounts: ReadonlyMap<CategoryId, number>;
  editingId: CategoryId | null;
  onEdit(id: CategoryId): void;
  onCreate(): void;
  /** `offset` places up or down, or an absolute drop position when `toIndex` is given. */
  onMove(id: CategoryId, target: { offset: number } | { toIndex: number }): void;
  onRestore(id: CategoryId): void;
}

/** How many categories the region popover offers. */
const POPOVER_CATEGORY_COUNT = 4;

// === PUBLIC API ===

export function CategoryTable(props: CategoryTableProps) {
  const { activeCategories, archivedCategories, judgmentCounts, editingId } = props;
  const [draggedId, setDraggedId] = useState<CategoryId | null>(null);

  function handleKeyDown(event: KeyboardEvent, id: CategoryId) {
    if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) {
      return;
    }
    event.preventDefault();
    props.onMove(id, { offset: event.key === "ArrowUp" ? -1 : 1 });
  }

  function handleDrop(event: DragEvent, toIndex: number) {
    event.preventDefault();
    if (draggedId) {
      props.onMove(draggedId, { toIndex });
    }
    setDraggedId(null);
  }

  return (
    <div className={styles.listPanel}>
      <header className={styles.listHeader}>
        <div>
          <h2 className={styles.title}>Categories</h2>
          <p className={styles.subtitle}>
            A category says what to examine. The rating and note say what you thought.
          </p>
        </div>
        <Button variant="secondary" onClick={props.onCreate}>
          + New category
        </Button>
      </header>
      <div className={`${styles.row} ${styles.columnLabels}`} aria-hidden="true">
        <span />
        <span>NAME</span>
        <span>WHAT TO LOOK FOR</span>
        <span>JUDGMENTS</span>
        <span />
      </div>
      <ul className={styles.rows} aria-label="Active categories">
        {activeCategories.map((category, index) => (
          <li
            key={category.id}
            className={styles.row}
            data-editing={category.id === editingId || undefined}
            data-dragging={category.id === draggedId || undefined}
            onDragOver={(event) => draggedId && event.preventDefault()}
            onDrop={(event) => handleDrop(event, index)}
          >
            <span className={styles.handleCell}>
              <button
                type="button"
                className={styles.handle}
                draggable
                aria-label={`Reorder ${category.name}`}
                aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                onDragStart={() => setDraggedId(category.id)}
                onDragEnd={() => setDraggedId(null)}
                onKeyDown={(event) => handleKeyDown(event, category.id)}
              >
                ⇕
              </button>
              <span className={styles.moveButtons}>
                <button
                  type="button"
                  className={styles.moveButton}
                  aria-label={`Move ${category.name} up`}
                  disabled={index === 0}
                  onClick={() => props.onMove(category.id, { offset: -1 })}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className={styles.moveButton}
                  aria-label={`Move ${category.name} down`}
                  disabled={index === activeCategories.length - 1}
                  onClick={() => props.onMove(category.id, { offset: 1 })}
                >
                  ↓
                </button>
              </span>
            </span>
            <span className={styles.name}>{category.name}</span>
            <span className={styles.guidance}>{category.guidance}</span>
            <span className={styles.count}>{formatCount(judgmentCounts.get(category.id))}</span>
            <button
              type="button"
              className={styles.rowAction}
              aria-label={`Edit ${category.name}`}
              onClick={() => props.onEdit(category.id)}
            >
              {category.id === editingId ? "EDITING ›" : "EDIT"}
            </button>
          </li>
        ))}
      </ul>
      {archivedCategories.length > 0 ? (
        <>
          <h3 className={styles.archivedHeading}>ARCHIVED · HIDDEN FROM NEW ENTRIES</h3>
          <ul className={styles.rows} aria-label="Archived categories">
            {archivedCategories.map((category) => (
              <li key={category.id} className={`${styles.row} ${styles.archivedRow}`}>
                <span />
                <span className={styles.name}>{category.name}</span>
                <span className={styles.guidance}>{category.guidance}</span>
                <span className={styles.count}>{formatCount(judgmentCounts.get(category.id))}</span>
                <button
                  type="button"
                  className={styles.rowAction}
                  aria-label={`Restore ${category.name}`}
                  onClick={() => props.onRestore(category.id)}
                >
                  RESTORE
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <div className={styles.spacer} />
      <p className={styles.footnote}>
        The first {POPOVER_CATEGORY_COUNT} appear in the region popover. Drag ⇕ to reorder, or focus it and
        press Alt+↑ or Alt+↓.
      </p>
    </div>
  );
}

// === PRIVATE HELPERS ===

function formatCount(count: number | undefined): string {
  return String(count ?? 0).padStart(2, "0");
}
