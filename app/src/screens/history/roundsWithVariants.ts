import type { RoundId, WorkspaceId } from "../../domain/ids";
import { type Result, succeed } from "../../domain/result";
import type { Round, Variant } from "../../domain/studio.types";
import type { StudioRepository } from "../../session/repository.types";

// === TYPES ===

/** Every round of a workspace, oldest first, with its variants: enough for lineage, progress and crop sources. */
export interface RoundsWithVariants {
  rounds: readonly Round[];
  variantsByRoundId: ReadonlyMap<RoundId, readonly Variant[]>;
  /** Regions marked on each round's designs: the ◆ count, as on the contact sheet. */
  markCountByRoundId: ReadonlyMap<RoundId, number>;
}

// === PUBLIC API ===

export async function loadRoundsWithVariants(
  repository: StudioRepository,
  workspaceId: WorkspaceId,
): Promise<Result<RoundsWithVariants>> {
  const listed = await repository.listRounds(workspaceId);
  if (!listed.ok) {
    return listed;
  }
  const rounds = [...listed.value].sort((first, second) => first.number - second.number);
  const variantResults = await Promise.all(rounds.map((round) => repository.listVariants(round.id)));
  const variantsByRoundId = new Map<RoundId, readonly Variant[]>();
  for (const [index, variantResult] of variantResults.entries()) {
    const round = rounds[index];
    if (!variantResult.ok) {
      return variantResult;
    }
    if (round) {
      variantsByRoundId.set(round.id, variantResult.value);
    }
  }
  const regions = await repository.listRegions({ workspaceId });
  if (!regions.ok) {
    return regions;
  }
  const markCountByRoundId = new Map<RoundId, number>();
  for (const region of regions.value) {
    markCountByRoundId.set(region.roundId, (markCountByRoundId.get(region.roundId) ?? 0) + 1);
  }
  return succeed({ rounds, variantsByRoundId, markCountByRoundId });
}

export function roundLabel(round: Round): string {
  return `R${round.number}`;
}

export function roundLabelWithName(round: Round): string {
  return round.name ? `${roundLabel(round)} · ${round.name}` : roundLabel(round);
}

export function variantLabel(variant: Variant): string {
  return `V-${String(variant.number).padStart(2, "0")}`;
}
