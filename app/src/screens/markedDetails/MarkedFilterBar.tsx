import { Chip, Divider, Segmented, Select } from "@ui";
import type { CategoryId, RoundId } from "../../domain/ids";
import type { Category, Polarity, Round } from "../../domain/studio.types";
import styles from "./MarkedFilterBar.module.css";
import { type BrowseBy, type MarkedFilters, UNTAGGED } from "./markedOverview";

// === PUBLIC API ===

export interface MarkedFilterBarProps {
  filters: MarkedFilters;
  categories: readonly Category[];
  rounds: readonly Round[];
  onChange: (next: MarkedFilters) => void;
}

/** Browse mode, then category, polarity and round filters. */
export function MarkedFilterBar({ filters, categories, rounds, onChange }: MarkedFilterBarProps) {
  const categoryOptions = [ALL_CATEGORIES, ...categories.map((category) => category.name), UNTAGGED_OPTION];
  const roundOptions = [ALL_ROUNDS, ...rounds.map(roundOption)];
  const category = categories.find((candidate) => candidate.id === filters.categoryKey);
  const categoryValue =
    filters.categoryKey === UNTAGGED ? UNTAGGED_OPTION : (category?.name ?? ALL_CATEGORIES);
  const round = rounds.find((candidate) => candidate.id === filters.roundId);

  return (
    <div className={styles.bar}>
      <span className={styles.label}>BROWSE BY</span>
      <Segmented
        aria-label="Browse by"
        options={BROWSE_OPTIONS}
        value={filters.browseBy}
        onValueChange={(value) => onChange({ ...filters, browseBy: value as BrowseBy })}
      />
      <Divider orientation="vertical" tone="strong" className={styles.divider} />
      <span className={styles.label}>FILTER</span>
      <Select
        label="Category filter"
        options={categoryOptions}
        value={categoryValue}
        onValueChange={(next) => onChange({ ...filters, categoryKey: categoryKeyOf(next, categories) })}
      />
      {POLARITY_CHIPS.map(({ polarity, text }) => {
        const isSelected = filters.polarities.includes(polarity);
        return (
          <Chip
            key={polarity}
            isSelected={isSelected}
            aria-pressed={isSelected}
            onClick={() => onChange({ ...filters, polarities: togglePolarity(filters.polarities, polarity) })}
          >
            {text}
          </Chip>
        );
      })}
      <Select
        label="Round filter"
        options={roundOptions}
        value={round ? roundOption(round) : ALL_ROUNDS}
        onValueChange={(next) => onChange({ ...filters, roundId: roundIdOf(next, rounds) })}
      />
    </div>
  );
}

// === PRIVATE HELPERS ===

const ALL_CATEGORIES = "ALL CATEGORIES";
const UNTAGGED_OPTION = "UNTAGGED";
const ALL_ROUNDS = "ALL ROUNDS";
const BROWSE_OPTIONS = [
  { value: "aspect", label: "ASPECT" },
  { value: "round", label: "ROUND" },
  { value: "rating", label: "RATING" },
];
const POLARITY_CHIPS: readonly { polarity: Polarity; text: string }[] = [
  { polarity: "positive", text: "+ POS" },
  { polarity: "negative", text: "− NEG" },
  { polarity: "neutral", text: "■ NEUTRAL" },
  { polarity: "unrated", text: "○ UNRATED" },
];

function roundOption(round: Round): string {
  return `ROUND ${round.number}`;
}

function categoryKeyOf(option: string, categories: readonly Category[]): CategoryId | typeof UNTAGGED | null {
  if (option === UNTAGGED_OPTION) {
    return UNTAGGED;
  }
  return categories.find((category) => category.name === option)?.id ?? null;
}

function roundIdOf(option: string, rounds: readonly Round[]): RoundId | null {
  return rounds.find((round) => roundOption(round) === option)?.id ?? null;
}

function togglePolarity(current: readonly Polarity[], polarity: Polarity): readonly Polarity[] {
  return current.includes(polarity) ? current.filter((entry) => entry !== polarity) : [...current, polarity];
}
