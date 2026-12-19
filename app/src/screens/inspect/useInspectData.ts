import { asId, type RoundId, type VariantId, type WorkspaceId } from "../../domain/ids";
import { fail, type Result, succeed } from "../../domain/result";
import type { Category, Judgment, Region, Round, Variant, Workspace } from "../../domain/studio.types";
import { type QueryState, useStudioQuery } from "../../services/useStudioQuery";
import type { StudioRepository } from "../../session/repository.types";

// === TYPES ===

export interface InspectData {
  workspace: Workspace;
  round: Round;
  /** In sheet order (variant number), for Prev and Next. */
  variants: readonly Variant[];
  variant: Variant;
  categories: readonly Category[];
  /** Regions on this variant, in label order. */
  regions: readonly Region[];
  /** Every judgment on this variant's regions. */
  judgments: readonly Judgment[];
}

// === PUBLIC API ===

/** Everything the inspect screen shows, re-read after any write. */
export function useInspectData(
  workspaceId: string,
  roundId: string,
  variantId: string,
): QueryState<InspectData> {
  return useStudioQuery(
    (repository) => loadInspectData(repository, workspaceId, roundId, variantId),
    [workspaceId, roundId, variantId],
  );
}

// === PRIVATE HELPERS ===

async function loadInspectData(
  repository: StudioRepository,
  workspaceId: string,
  roundId: string,
  variantId: string,
): Promise<Result<InspectData>> {
  const [workspace, round, variants, categories, regions] = await Promise.all([
    repository.getWorkspace(asId<WorkspaceId>(workspaceId)),
    repository.getRound(asId<RoundId>(roundId)),
    repository.listVariants(asId<RoundId>(roundId)),
    repository.listCategories(asId<WorkspaceId>(workspaceId)),
    repository.listRegions({ variantId: asId<VariantId>(variantId) }),
  ]);
  if (!workspace.ok) {
    return workspace;
  }
  if (!round.ok) {
    return round;
  }
  if (!variants.ok) {
    return variants;
  }
  if (!categories.ok) {
    return categories;
  }
  if (!regions.ok) {
    return regions;
  }
  const sortedVariants = [...variants.value].sort((a, b) => a.number - b.number);
  const variant = sortedVariants.find((candidate) => candidate.id === variantId);
  if (!variant) {
    return fail("not-found", `Variant ${variantId} is not in round R${round.value.number}.`);
  }
  const judgments = await Promise.all(
    regions.value.map((region) => repository.listJudgments({ regionId: region.id })),
  );
  const allJudgments: Judgment[] = [];
  for (const result of judgments) {
    if (!result.ok) {
      return result;
    }
    allJudgments.push(...result.value);
  }
  return succeed({
    workspace: workspace.value,
    round: round.value,
    variants: sortedVariants,
    variant,
    categories: categories.value,
    regions: [...regions.value].sort((a, b) => a.number - b.number),
    judgments: allJudgments,
  });
}
