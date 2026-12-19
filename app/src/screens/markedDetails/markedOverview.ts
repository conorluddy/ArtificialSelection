import type { CategoryId, RoundId } from "../../domain/ids";
import { polarityOf } from "../../domain/polarity";
import type { Category, Judgment, Polarity, Region, Round } from "../../domain/studio.types";

// === TYPES ===

export type BrowseBy = "aspect" | "round" | "rating";

/** Judgments with no category are filtered with this key. */
export const UNTAGGED = "untagged";

export interface MarkedFilters {
  browseBy: BrowseBy;
  /** null shows every category. */
  categoryKey: CategoryId | typeof UNTAGGED | null;
  /** Empty shows every polarity. */
  polarities: readonly Polarity[];
  /** null shows every round. */
  roundId: RoundId | null;
}

export interface MarkedCard {
  region: Region;
  /** Only this group's judgments: the ones in focus. Empty for a region awaiting review. */
  judgments: readonly Judgment[];
  /** Titles of the other groups this region also appears in. */
  alsoInTitles: readonly string[];
}

export interface MarkedGroup {
  key: string;
  title: string;
  cards: readonly MarkedCard[];
  judgmentCount: number;
}

export interface MarkedOverview {
  /** Whole workspace, whatever the filters. */
  totals: { regionCount: number; judgmentCount: number; awaitingReviewCount: number };
  groups: readonly MarkedGroup[];
  /** Every judgment the filters currently show, in any group. */
}

export interface MarkedOverviewInput {
  regions: readonly Region[];
  judgments: readonly Judgment[];
  categories: readonly Category[];
  rounds: readonly Round[];
  filters: MarkedFilters;
}

export const DEFAULT_FILTERS: MarkedFilters = {
  browseBy: "aspect",
  categoryKey: null,
  polarities: [],
  roundId: null,
};

// === PUBLIC API ===

/** Groups saved regions by the chosen browse mode. A region whose judgments span groups appears in each. */
export function buildMarkedOverview(input: MarkedOverviewInput): MarkedOverview {
  const { regions, judgments, filters } = input;
  const judgmentsByRegion = groupBy(judgments, (judgment) => judgment.regionId);
  const awaitingRegions = regions.filter((region) => !judgmentsByRegion.has(region.id));
  const regionById = new Map(regions.map((region) => [region.id, region]));

  const visibleJudgments = judgments.filter((judgment) => {
    const region = regionById.get(judgment.regionId);
    return region !== undefined && isJudgmentVisible(judgment, region, filters);
  });
  const hasJudgmentFilter = filters.categoryKey !== null || filters.polarities.length > 0;
  const visibleAwaiting = hasJudgmentFilter
    ? []
    : awaitingRegions.filter((region) => filters.roundId === null || region.roundId === filters.roundId);

  const definitions = groupDefinitions(input);
  const groupKeyOf = groupKeyFunction(filters.browseBy, regionById);
  const judgmentsByGroup = groupBy(visibleJudgments, groupKeyOf);
  const titlesByRegion = titlesOfGroupsByRegion(definitions, visibleJudgments, groupKeyOf);

  const groups: MarkedGroup[] = [];
  for (const definition of definitions) {
    const members = judgmentsByGroup.get(definition.key) ?? [];
    if (members.length > 0) {
      groups.push(buildGroup(definition, members, regionById, titlesByRegion));
    }
  }
  if (visibleAwaiting.length > 0) {
    groups.push({
      key: AWAITING_KEY,
      title: "Awaiting review",
      judgmentCount: 0,
      cards: [...visibleAwaiting]
        .sort(byRegionNumber)
        .map((region) => ({ region, judgments: [], alsoInTitles: [] })),
    });
  }

  return {
    totals: {
      regionCount: regions.length,
      judgmentCount: judgments.length,
      awaitingReviewCount: awaitingRegions.length,
    },
    groups,
  };
}

// === PRIVATE HELPERS ===

const AWAITING_KEY = "awaiting";

interface GroupDefinition {
  key: string;
  title: string;
}

const POLARITY_TITLES: Readonly<Record<Polarity, string>> = {
  positive: "Positive",
  neutral: "Neutral",
  negative: "Negative",
  unrated: "Unrated",
};

function isJudgmentVisible(judgment: Judgment, region: Region, filters: MarkedFilters): boolean {
  if (filters.roundId !== null && region.roundId !== filters.roundId) {
    return false;
  }
  if (filters.categoryKey !== null && (judgment.categoryId ?? UNTAGGED) !== filters.categoryKey) {
    return false;
  }
  return filters.polarities.length === 0 || filters.polarities.includes(polarityOf(judgment.rating));
}

function groupDefinitions({ categories, rounds, filters }: MarkedOverviewInput): readonly GroupDefinition[] {
  switch (filters.browseBy) {
    case "aspect":
      return [
        ...categories.map((category) => ({
          key: category.id,
          title: category.isArchived ? `${category.name} (archived)` : category.name,
        })),
        { key: UNTAGGED, title: "Untagged notes" },
      ];
    case "round":
      return [...rounds]
        .sort((first, second) => first.number - second.number)
        .map((round) => ({ key: round.id, title: roundTitle(round) }));
    case "rating":
      return (["positive", "neutral", "negative", "unrated"] as const).map((polarity) => ({
        key: polarity,
        title: POLARITY_TITLES[polarity],
      }));
  }
}

function groupKeyFunction(
  browseBy: BrowseBy,
  regionById: ReadonlyMap<string, Region>,
): (judgment: Judgment) => string {
  switch (browseBy) {
    case "aspect":
      return (judgment) => judgment.categoryId ?? UNTAGGED;
    case "round":
      return (judgment) => regionById.get(judgment.regionId)?.roundId ?? "";
    case "rating":
      return (judgment) => polarityOf(judgment.rating);
  }
}

function buildGroup(
  definition: GroupDefinition,
  members: readonly Judgment[],
  regionById: ReadonlyMap<string, Region>,
  titlesByRegion: ReadonlyMap<string, ReadonlyMap<string, string>>,
): MarkedGroup {
  const cards: MarkedCard[] = [];
  for (const [regionId, regionJudgments] of groupBy(members, (judgment) => judgment.regionId)) {
    const region = regionById.get(regionId);
    if (!region) {
      continue;
    }
    const alsoInTitles = [...(titlesByRegion.get(regionId) ?? [])]
      .filter(([key]) => key !== definition.key)
      .map(([, title]) => title);
    cards.push({ region, judgments: regionJudgments, alsoInTitles });
  }
  cards.sort((first, second) => byRegionNumber(first.region, second.region));
  return { key: definition.key, title: definition.title, cards, judgmentCount: members.length };
}

/** For each region, the groups (in display order) its visible judgments fall into. */
function titlesOfGroupsByRegion(
  definitions: readonly GroupDefinition[],
  judgments: readonly Judgment[],
  groupKeyOf: (judgment: Judgment) => string,
): ReadonlyMap<string, ReadonlyMap<string, string>> {
  const keysByRegion = groupBy(judgments, (judgment) => judgment.regionId);
  const result = new Map<string, Map<string, string>>();
  for (const [regionId, regionJudgments] of keysByRegion) {
    const keys = new Set(regionJudgments.map(groupKeyOf));
    result.set(
      regionId,
      new Map(definitions.filter((definition) => keys.has(definition.key)).map((d) => [d.key, d.title])),
    );
  }
  return result;
}

function roundTitle(round: Round): string {
  return round.name ? `R${round.number} · ${round.name}` : `R${round.number}`;
}

function byRegionNumber(first: Region, second: Region): number {
  return first.number - second.number;
}

function groupBy<Item>(items: readonly Item[], keyOf: (item: Item) => string): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) {
      group.push(item);
    } else {
      groups.set(key, [item]);
    }
  }
  return groups;
}
