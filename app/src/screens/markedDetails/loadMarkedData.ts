import type { WorkspaceId } from "../../domain/ids";
import type { Result } from "../../domain/result";
import type { Category, Judgment, Region, Round, Variant, Workspace } from "../../domain/studio.types";
import type { StudioRepository } from "../../session/repository.types";

// === TYPES ===

export interface MarkedData {
  workspace: Workspace;
  regions: readonly Region[];
  judgments: readonly Judgment[];
  categories: readonly Category[];
  rounds: readonly Round[];
  variants: readonly Variant[];
}

// === PUBLIC API ===

/** Everything the overview needs, in one read. Fails with the first storage error. */
export async function loadMarkedData(
  repository: StudioRepository,
  workspaceId: WorkspaceId,
): Promise<Result<MarkedData>> {
  const [workspace, regions, judgments, categories, rounds] = await Promise.all([
    repository.getWorkspace(workspaceId),
    repository.listRegions({ workspaceId }),
    repository.listJudgments({ workspaceId }),
    repository.listCategories(workspaceId),
    repository.listRounds(workspaceId),
  ]);
  if (!workspace.ok) {
    return workspace;
  }
  if (!regions.ok) {
    return regions;
  }
  if (!judgments.ok) {
    return judgments;
  }
  if (!categories.ok) {
    return categories;
  }
  if (!rounds.ok) {
    return rounds;
  }

  const variantsByRound = await Promise.all(rounds.value.map((round) => repository.listVariants(round.id)));
  const variants: Variant[] = [];
  for (const listed of variantsByRound) {
    if (!listed.ok) {
      return listed;
    }
    variants.push(...listed.value);
  }
  return {
    ok: true,
    value: {
      workspace: workspace.value,
      regions: regions.value,
      judgments: judgments.value,
      categories: categories.value,
      rounds: rounds.value,
      variants,
    },
  };
}
