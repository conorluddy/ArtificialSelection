import { Tag } from "@ui";
import type { RoundId } from "../../domain/ids";
import type { Round, Variant } from "../../domain/studio.types";
import { formatDayMonth } from "./formatDate";
import styles from "./history.module.css";
import type { LineageEntry } from "./lineage";
import { roundLabel } from "./roundsWithVariants";

// === PUBLIC API ===

export interface LineageListProps {
  entries: readonly LineageEntry[];
  variantsByRoundId: ReadonlyMap<RoundId, readonly Variant[]>;
  markCountByRoundId: ReadonlyMap<RoundId, number>;
  currentRoundId: RoundId | null;
  selectedRoundId: RoundId | null;
  onSelect(roundId: RoundId): void;
}

/** The rounds, oldest first. Each round is one button: selecting it shows its input summary beside the tree. */
export function LineageList({
  entries,
  variantsByRoundId,
  markCountByRoundId,
  currentRoundId,
  selectedRoundId,
  onSelect,
}: LineageListProps) {
  return (
    <ul className={styles.lineage} aria-label="Rounds, oldest first">
      {entries.map((entry) => {
        const { round } = entry;
        const isSelected = round.id === selectedRoundId;
        const variants = variantsByRoundId.get(round.id) ?? [];
        return (
          <li key={round.id}>
            <button
              type="button"
              className={isSelected ? styles.roundRowSelected : styles.roundRow}
              aria-current={isSelected ? "true" : undefined}
              onClick={() => onSelect(round.id)}
            >
              <span className={styles.branchGlyph} aria-hidden="true">
                ■
              </span>
              <span className={styles.roundNumber}>{roundLabel(round)}</span>
              <span className={round.name ? styles.roundName : styles.roundNameEmpty}>
                {round.name ?? "Unnamed"}
              </span>
              {round.id === currentRoundId ? <Tag variant="solid">CURRENT</Tag> : null}
              <span className={styles.roundMeta}>
                {describeRound(round, variants, markCountByRoundId.get(round.id) ?? 0)}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// === PRIVATE HELPERS ===

function describeRound(round: Round, variants: readonly Variant[], markCount: number): string {
  return [
    round.status.toUpperCase(),
    `${variants.length} ${variants.length === 1 ? "DESIGN" : "DESIGNS"}`,
    `◆ ${String(markCount).padStart(2, "0")}`,
    formatDayMonth(round.createdAt),
  ].join(" · ");
}
