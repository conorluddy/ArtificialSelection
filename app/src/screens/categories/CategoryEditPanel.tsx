import { Button, Field, Textarea } from "@ui";
import { useId, useState } from "react";
import { type CategoryId, createId, type WorkspaceId } from "../../domain/ids";
import type { Category } from "../../domain/studio.types";
import { useStudioMutation } from "../../services/useStudioMutation";
import styles from "./CategorySettingsScreen.module.css";
import { type GuidanceSnapshot, validateCategoryName } from "./categoryRules";

// === TYPES ===

export interface CategoryEditPanelProps {
  workspaceId: WorkspaceId;
  /** null while creating. */
  category: Category | null;
  categories: readonly Category[];
  judgmentCount: number;
  history: readonly GuidanceSnapshot[];
  /** Called after a successful save or archive, and on cancel. */
  onClose(): void;
}

// === PUBLIC API ===

/** Edits one category, or a new one. Keep this keyed by category so a draft never leaks between categories. */
export function CategoryEditPanel(props: CategoryEditPanelProps) {
  const { category, categories, judgmentCount, history } = props;
  const mutation = useStudioMutation();
  const isSaving = mutation.state.status === "saving";
  const saveError = mutation.state.status === "failed" ? mutation.state.error : null;
  const [name, setName] = useState(category?.name ?? "");
  const [guidance, setGuidance] = useState(category?.guidance ?? "");
  const [hasAttempted, setHasAttempted] = useState(false);
  const nameProblemId = useId();
  const nameHintId = useId();

  const nameProblem = validateCategoryName(name, categories, (category?.id ?? null) as CategoryId | null);
  const shownProblem = hasAttempted ? nameProblem : null;

  async function persist(record: Category) {
    const result = await mutation.run((repository) => repository.saveCategory(record));
    if (result.ok) {
      props.onClose();
    }
  }

  function submit() {
    setHasAttempted(true);
    if (nameProblem !== null) {
      return;
    }
    void persist({
      id: category?.id ?? createId<CategoryId>(),
      workspaceId: props.workspaceId,
      name: name.trim(),
      guidance: guidance.trim(),
      isArchived: false,
    });
  }

  return (
    <form
      className={styles.panel}
      aria-label={category ? `Edit ${category.name}` : "New category"}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className={styles.panelHeading}>{category ? "EDIT CATEGORY" : "NEW CATEGORY"}</div>
      <div className={styles.panelBody}>
        <div className={styles.fieldGroup}>
          <Field
            label="Display name"
            value={name}
            placeholder="e.g. Make it pop"
            onValueChange={setName}
            aria-invalid={shownProblem !== null}
            aria-describedby={shownProblem ? nameProblemId : nameHintId}
            autoFocus
          />
          <NameNote
            problem={shownProblem}
            problemId={nameProblemId}
            hintId={nameHintId}
            judgmentCount={category ? judgmentCount : null}
          />
        </div>
        <Textarea
          label="What to look for"
          value={guidance}
          rows={3}
          placeholder="Say what to examine, e.g. one strong focal point."
          onValueChange={setGuidance}
        />
        <GuidanceHistory currentGuidance={guidance} history={history} />
      </div>
      {saveError ? (
        <div role="alert" className={styles.saveError}>
          <span>Could not save: {saveError.message} Your edit is kept.</span>
        </div>
      ) : null}
      <div className={styles.panelActions}>
        {category ? (
          <Button
            type="button"
            variant="text"
            onClick={() => category && void persist({ ...category, isArchived: true })}
            disabled={isSaving}
          >
            Archive
          </Button>
        ) : null}
        <span className={styles.spacer} />
        <Button type="button" variant="secondary" onClick={props.onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" glyph={saveError ? "↻" : "↵"} disabled={isSaving}>
          {saveError ? "Retry save" : "Save"}
        </Button>
      </div>
    </form>
  );
}

// === PRIVATE HELPERS ===

function NameNote({
  problem,
  problemId,
  hintId,
  judgmentCount,
}: {
  problem: string | null;
  problemId: string;
  hintId: string;
  /** null while creating. */
  judgmentCount: number | null;
}) {
  if (problem) {
    return (
      <span id={problemId} role="alert" className={styles.problem}>
        {problem}
      </span>
    );
  }
  const text =
    judgmentCount === null
      ? "Names must be unique among active categories."
      : `Renaming keeps its ${judgmentCount} existing ${judgmentCount === 1 ? "judgment" : "judgments"} attached.`;
  return (
    <span id={hintId} className={styles.hint}>
      {text}
    </span>
  );
}

function GuidanceHistory({
  currentGuidance,
  history,
}: {
  currentGuidance: string;
  history: readonly GuidanceSnapshot[];
}) {
  return (
    <section className={styles.history} aria-label="Guidance history">
      <h2 className={styles.historyHeading}>GUIDANCE HISTORY</h2>
      <div className={styles.historyRow}>
        <span className={styles.historyLabel}>NEXT ROUND</span>
        <span>
          Uses the wording above.
          {currentGuidance.trim() === "" ? " (Empty for now.)" : ""}
        </span>
      </div>
      {history.map((snapshot) => (
        <div key={snapshot.roundId} className={styles.historyRow}>
          <span className={styles.historyLabel}>R{snapshot.roundNumber} · SENT</span>
          <span className={styles.historySent}>
            {snapshot.guidance.trim() === ""
              ? "No wording. Kept as supplied."
              : `“${snapshot.guidance}” Kept as supplied.`}
          </span>
        </div>
      ))}
    </section>
  );
}
