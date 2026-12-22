import { useState } from "react";
import { asId, type CategoryId, type WorkspaceId } from "../../domain/ids";
import { fail, type Result, succeed } from "../../domain/result";
import type { Category, Judgment, Round, Workspace } from "../../domain/studio.types";
import { useStudioMutation } from "../../services/useStudioMutation";
import { useStudioQuery } from "../../services/useStudioQuery";
import { IS_STATIC_SITE } from "../../session/defaultSessionClient";
import type { StudioRepository } from "../../session/repository.types";
import { ScreenFrame } from "../../shell/ScreenFrame";
import { sessionTrail } from "../../shell/trail";
import type { ScreenProps } from "../screen.types";
import { CategoryEditPanel } from "./CategoryEditPanel";
import styles from "./CategorySettingsScreen.module.css";
import { CategoryTable } from "./CategoryTable";
import {
  collectGuidanceHistory,
  countJudgmentsByCategory,
  reorderActive,
  splitByArchived,
} from "./categoryRules";

// === TYPES ===

type Editing = { kind: "new" } | { kind: "existing"; id: CategoryId } | null;

interface SettingsData {
  workspace: Workspace;
  categories: readonly Category[];
  judgments: readonly Judgment[];
  rounds: readonly Round[];
}

// === PUBLIC API ===

/** Canvas screen: 05 Category settings. */
export function CategorySettingsScreen({ route, navigate }: ScreenProps<"categories">) {
  const workspaceId = asId<WorkspaceId>(route.workspaceId);
  const query = useStudioQuery((repository) => loadSettings(repository, workspaceId), [workspaceId]);

  if (query.status === "loading") {
    return (
      <ScreenFrame title="Categories" navigate={navigate}>
        <p className={styles.status} role="status">
          Loading categories…
        </p>
      </ScreenFrame>
    );
  }
  if (query.status === "failed") {
    return (
      <ScreenFrame title="Categories" navigate={navigate}>
        <p className={styles.status} role="alert">
          {query.error.code === "not-found"
            ? "This session does not exist. Go home to open one."
            : `Could not load categories: ${query.error.message}`}
        </p>
      </ScreenFrame>
    );
  }
  return (
    <ScreenFrame
      title="Categories"
      trail={sessionTrail(route.workspaceId, query.value.workspace.name)}
      navigate={navigate}
      hasCategoriesLink={false}
    >
      <SettingsLayout data={query.value} />
    </ScreenFrame>
  );
}

// === PRIVATE HELPERS ===

async function loadSettings(
  repository: StudioRepository,
  workspaceId: WorkspaceId,
): Promise<Result<SettingsData>> {
  const [workspace, categories, judgments, rounds] = await Promise.all([
    repository.getWorkspace(workspaceId),
    repository.listCategories(workspaceId),
    repository.listJudgments({ workspaceId }),
    repository.listRounds(workspaceId),
  ]);
  const failure = [workspace, categories, judgments, rounds].find((result) => !result.ok);
  if (failure && !failure.ok) {
    return failure;
  }
  if (!workspace.ok || !categories.ok || !judgments.ok || !rounds.ok) {
    return fail("invalid-input", "Could not load the category settings.");
  }
  return succeed<SettingsData>({
    workspace: workspace.value,
    categories: categories.value,
    judgments: judgments.value,
    rounds: rounds.value,
  });
}

function SettingsLayout({ data }: { data: SettingsData }) {
  const { workspace, categories, judgments, rounds } = data;
  const [editing, setEditing] = useState<Editing>(null);
  const listMutation = useStudioMutation();
  const [retryLastChange, setRetryLastChange] = useState<(() => void) | null>(null);
  const { active, archived } = splitByArchived(categories);

  const judgmentCounts = countJudgmentsByCategory(judgments);

  function change(write: Parameters<typeof listMutation.run>[0]) {
    const attempt = () => void listMutation.run(write);
    setRetryLastChange(() => attempt);
    attempt();
  }

  function writeOrder(order: readonly CategoryId[]) {
    change((repository) => repository.updateWorkspace(workspace.id, { categoryOrder: order }));
  }

  function handleMove(id: CategoryId, target: { offset: number } | { toIndex: number }) {
    const order = reorderActive(active, archived, id, target);
    if (order) {
      writeOrder(order);
    }
  }

  function handleRestore(id: CategoryId) {
    const category = categories.find((candidate) => candidate.id === id);
    if (category) {
      change((repository) => repository.saveCategory({ ...category, isArchived: false }));
    }
  }

  const editedCategory =
    editing?.kind === "existing" ? (categories.find((c) => c.id === editing.id) ?? null) : null;
  const panelKey = editing?.kind === "existing" ? editing.id : editing?.kind === "new" ? "new" : "none";

  return (
    <div className={styles.layout}>
      <div className={styles.listColumn}>
        <CategoryTable
          activeCategories={active}
          archivedCategories={archived}
          judgmentCounts={judgmentCounts}
          editingId={editing?.kind === "existing" ? editing.id : null}
          onEdit={(id) => setEditing({ kind: "existing", id })}
          onCreate={() => setEditing({ kind: "new" })}
          onMove={handleMove}
          onRestore={handleRestore}
        />
        {listMutation.state.status === "failed" ? (
          <div role="alert" className={styles.saveError}>
            <span>Could not save the change: {listMutation.state.error.message}</span>
            <button type="button" className={styles.retry} onClick={() => retryLastChange?.()}>
              RETRY ↻
            </button>
          </div>
        ) : null}
      </div>
      {editing ? (
        <CategoryEditPanel
          key={panelKey}
          workspaceId={workspace.id}
          category={editedCategory}
          categories={categories}
          judgmentCount={editedCategory ? (judgmentCounts.get(editedCategory.id) ?? 0) : 0}
          history={editedCategory ? collectGuidanceHistory(rounds, editedCategory) : []}
          onClose={() => setEditing(null)}
        />
      ) : (
        <div className={styles.panel}>
          <div className={styles.panelHeading}>EDIT CATEGORY</div>
          <p className={styles.panelEmpty}>
            Pick a category to edit, or add a new one.{" "}
            {IS_STATIC_SITE
              ? "In this demo, changes stay in this tab."
              : "Categories are kept in the session folder, and the agent reads them before each round."}
          </p>
        </div>
      )}
    </div>
  );
}
