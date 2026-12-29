import { StarRating } from "@ui";
import type { RegionId } from "../../domain/ids";
import type { Artwork, Brief, Category, Judgment, Region } from "../../domain/studio.types";
import type { DeletedRegion } from "../../session/repository.types";
import styles from "./Inspect.module.css";
import { regionLabel } from "./InspectCanvas";
import { NoteText } from "./NoteText";
import { RegionCrop } from "./RegionCrop";

// === PUBLIC API ===

export interface RegionListProps {
  variantLabel: string;
  artwork: Artwork | null;
  brief: Brief;
  regions: readonly Region[];
  judgments: readonly Judgment[];
  categories: readonly Category[];
  selectedRegionId: RegionId | null;
  removed: DeletedRegion | null;
  /** Judged and rendering rounds cannot change, so regions cannot be removed. */
  isLocked: boolean;
  errorMessage: string | null;
  onSelect: (regionId: RegionId) => void;
  onRemove: (regionId: RegionId) => void;
  onUndoRemove: () => void;
}

/** "Regions on V-07": each region's crop and its judgments, read-only. Selecting one opens its popover. */
export function RegionList(props: RegionListProps) {
  const { regions, judgments, categories } = props;
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  return (
    <aside className={styles.regionList} aria-label={`Regions on ${props.variantLabel}`}>
      <div className={styles.listHeader}>
        <h2 className={styles.listTitle}>REGIONS ON {props.variantLabel}</h2>
        <span className={styles.quiet}>{String(regions.length).padStart(2, "0")} SAVED</span>
      </div>
      <ul className={styles.listItems}>
        {regions.length === 0 ? (
          <li className={styles.listEmpty}>
            {props.isLocked
              ? "No regions on this design."
              : "No regions yet. Drag across any detail to mark it."}
          </li>
        ) : null}
        {regions.map((region) => {
          const regionJudgments = judgments.filter((judgment) => judgment.regionId === region.id);
          const label = regionLabel(region);
          return (
            <li
              key={region.id}
              className={styles.listItem}
              data-selected={region.id === props.selectedRegionId}
            >
              <RegionCrop
                artwork={props.artwork}
                brief={props.brief}
                rect={region.rect}
                widthPx={72}
                heightPx={32}
                label={`Crop of ${label}`}
              />
              <div className={styles.listBody}>
                <div className={styles.listLine}>
                  <button
                    type="button"
                    className={styles.regionButton}
                    data-region-id={region.id}
                    aria-expanded={region.id === props.selectedRegionId}
                    onClick={() => props.onSelect(region.id)}
                  >
                    {label}
                    {region.elementLabel ? ` · ${region.elementLabel.toUpperCase()}` : ""}
                  </button>
                  <span className={styles.quiet}>{judgmentCountLabel(regionJudgments)}</span>
                </div>
                {regionJudgments.length === 0 ? (
                  <p className={styles.secondary}>Saved for later. No judgment yet.</p>
                ) : (
                  regionJudgments.map((judgment) => (
                    <JudgmentSummary
                      key={judgment.id}
                      judgment={judgment}
                      categoryName={judgment.categoryId ? categoryNames.get(judgment.categoryId) : undefined}
                    />
                  ))
                )}
                <button
                  type="button"
                  className={styles.textAction}
                  aria-label={`Remove region ${label}`}
                  disabled={props.isLocked}
                  onClick={() => props.onRemove(region.id)}
                >
                  REMOVE
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className={styles.listFooter} aria-live="polite">
        {props.errorMessage ? <p className={styles.error}>{props.errorMessage}</p> : null}
        {props.removed ? (
          <div className={styles.undoRow}>
            <span>Removed region {regionLabel(props.removed.region)}</span>
            <button type="button" className={styles.textAction} onClick={props.onUndoRemove}>
              UNDO <span aria-hidden="true">↶</span>
            </button>
          </div>
        ) : null}
      </div>
    </aside>
  );
}

// === PRIVATE HELPERS ===

function JudgmentSummary({
  judgment,
  categoryName,
}: {
  judgment: Judgment;
  categoryName: string | undefined;
}) {
  const name = categoryName ?? "No category";
  return (
    <div className={styles.summary}>
      <div className={styles.summaryLine}>
        <span>{name}</span>
        {judgment.rating === 0 ? (
          <span className={styles.quiet}>UNRATED</span>
        ) : (
          <StarRating value={judgment.rating} density="list" label={name} isReadOnly />
        )}
      </div>
      {judgment.note ? (
        <p className={styles.summaryNote}>
          “<NoteText note={judgment.note} />”
        </p>
      ) : null}
      {judgment.attachments.length > 0 ? (
        <span className={styles.quiet}>{imageCountLabel(judgment.attachments.length)}</span>
      ) : null}
    </div>
  );
}

function imageCountLabel(count: number): string {
  return count === 1 ? "1 IMAGE" : `${count} IMAGES`;
}

function judgmentCountLabel(judgments: readonly Judgment[]): string {
  if (judgments.length === 0) {
    return "UNRATED";
  }
  return judgments.length === 1 ? "1 JUDGMENT" : `${judgments.length} JUDGMENTS`;
}
