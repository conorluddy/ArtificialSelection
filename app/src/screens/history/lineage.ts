import type { RoundId } from "../../domain/ids";
import type { Round } from "../../domain/studio.types";

// === TYPES ===

/** Rounds are linear: each was made by the agent from the one before. */
export interface LineageEntry {
  round: Round;
  /** The round it was made from; null for the first round. */
  previousRound: Round | null;
}

/** How the round a judgment came from relates to the round that responds to it. */
export type SourceRelation = "same-round" | "previous" | "earlier";

// === PUBLIC API ===

/** Oldest first, each entry carrying the round before it. */
export function buildLineage(rounds: readonly Round[]): LineageEntry[] {
  const sorted = [...rounds].sort((first, second) => first.number - second.number);
  return sorted.map((round, index) => ({ round, previousRound: sorted[index - 1] ?? null }));
}

export function relationOfSource(
  rounds: readonly Round[],
  round: Round,
  sourceRoundId: RoundId,
): SourceRelation {
  if (sourceRoundId === round.id) {
    return "same-round";
  }
  const previousRound = buildLineage(rounds).find((entry) => entry.round.id === round.id)?.previousRound;
  return previousRound?.id === sourceRoundId ? "previous" : "earlier";
}
