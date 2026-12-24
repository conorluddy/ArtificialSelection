import type { RoundId, VariantId, WorkspaceId } from "../../domain/ids";
import { fail, type Result, succeed } from "../../domain/result";
import type { Region, Round, Variant, VariantFlag, Workspace } from "../../domain/studio.types";
import type { StudioRepository } from "../../session/repository.types";

// === TYPES ===

export interface SheetData {
  workspace: Workspace;
  round: Round;
  /** The parent round, when this one was started from another. */
  parentRound: Round | null;
  /** The round the agent made from this one, once it was judged. */
  nextRound: Round | null;
  /** In variant-number order. */
  variants: readonly Variant[];
  /** Workspace-wide: the top bar counts every region, the tiles count their own. */
  regionCount: number;
  markCountByVariant: ReadonlyMap<VariantId, number>;
  /** A variant that is not in the map has no flag. */
  flagByVariant: ReadonlyMap<VariantId, VariantFlag>;
}

// === PUBLIC API ===

/** Everything the sheet shows, or `not-found` when the workspace or round is unknown or they do not belong together. */
export async function loadSheetData(
  repository: StudioRepository,
  workspaceId: WorkspaceId,
  roundId: RoundId,
): Promise<Result<SheetData>> {
  const [workspace, rounds, variants, regions, flags] = await Promise.all([
    repository.getWorkspace(workspaceId),
    repository.listRounds(workspaceId),
    repository.listVariants(roundId),
    repository.listRegions({ workspaceId }),
    repository.listFlags(roundId),
  ]);
  if (!workspace.ok) {
    return workspace;
  }
  if (!rounds.ok) {
    return rounds;
  }
  const round = rounds.value.find((candidate) => candidate.id === roundId);
  if (!round) {
    return fail("not-found", `Round ${roundId} is not in this workspace.`);
  }
  if (!variants.ok) {
    return variants;
  }
  if (!regions.ok) {
    return regions;
  }
  if (!flags.ok) {
    return flags;
  }
  const { parent } = round;
  const parentRound =
    parent.kind === "round"
      ? (rounds.value.find((candidate) => candidate.id === parent.roundId) ?? null)
      : null;
  const nextRound =
    rounds.value.find(
      (candidate) => candidate.parent.kind === "round" && candidate.parent.roundId === round.id,
    ) ?? null;
  return succeed({
    workspace: workspace.value,
    round,
    parentRound,
    nextRound,
    variants: [...variants.value].sort((first, second) => first.number - second.number),
    regionCount: regions.value.length,
    markCountByVariant: countRegionsByVariant(regions.value),
    flagByVariant: flags.value,
  });
}

/** "V-07": the stable label on every tile. */
export function formatVariantLabel(number: number): string {
  return `V-${String(number).padStart(2, "0")}`;
}

// === PRIVATE HELPERS ===

function countRegionsByVariant(regions: readonly Region[]): ReadonlyMap<VariantId, number> {
  const counts = new Map<VariantId, number>();
  for (const region of regions) {
    counts.set(region.variantId, (counts.get(region.variantId) ?? 0) + 1);
  }
  return counts;
}
