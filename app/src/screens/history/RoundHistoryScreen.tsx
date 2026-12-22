import { StatusMessage } from "@ui";
import { useMemo, useState } from "react";
import { asId, type RoundId, type WorkspaceId } from "../../domain/ids";
import { type QueryState, useStudioQuery } from "../../services/useStudioQuery";
import { ScreenFrame } from "../../shell/ScreenFrame";
import { sessionTrail } from "../../shell/trail";
import type { ScreenProps } from "../screen.types";
import styles from "./history.module.css";
import { InputSummary } from "./InputSummary";
import { LineageList } from "./LineageList";
import { buildLineage } from "./lineage";
import { loadRoundsWithVariants } from "./roundsWithVariants";

// === PUBLIC API ===

/** Canvas screen: 07 Round history. Rounds are linear and written by the agent. */
export function RoundHistoryScreen({ route, navigate }: ScreenProps<"history">) {
  const workspaceId = asId<WorkspaceId>(route.workspaceId);
  const workspace = useStudioQuery((repository) => repository.getWorkspace(workspaceId), [workspaceId]);
  const history = useStudioQuery(
    (repository) => loadRoundsWithVariants(repository, workspaceId),
    [workspaceId],
  );
  const [pickedRoundId, setPickedRoundId] = useState<RoundId | null>(null);
  const entries = useMemo(
    () => (history.status === "ready" ? buildLineage(history.value.rounds) : []),
    [history],
  );

  if (workspace.status !== "ready" || history.status !== "ready") {
    return (
      <ScreenFrame title="Round history" navigate={navigate}>
        <QueryProblem queries={[workspace, history]} />
      </ScreenFrame>
    );
  }

  const { rounds, variantsByRoundId, markCountByRoundId } = history.value;
  const currentRoundId = rounds.at(-1)?.id ?? null;
  const selectedRoundId = pickedRoundId ?? currentRoundId;
  const selectedEntry = entries.find((entry) => entry.round.id === selectedRoundId);

  return (
    <ScreenFrame
      title="Round history"
      trail={sessionTrail(workspace.value.id, workspace.value.name)}
      navigate={navigate}
    >
      <div className={styles.layout}>
        <section className={styles.treePanel}>
          <header className={styles.panelHeader}>
            <h2 className={styles.panelTitle}>Round history</h2>
            <p className={styles.quiet}>
              Each round is the agent's answer to the one before. Open one to see what it changed and which
              judgments it acted on.
            </p>
          </header>
          {rounds.length === 0 ? (
            <p className={styles.empty}>No rounds yet. The agent has not rendered one.</p>
          ) : (
            <LineageList
              entries={entries}
              variantsByRoundId={variantsByRoundId}
              markCountByRoundId={markCountByRoundId}
              currentRoundId={currentRoundId}
              selectedRoundId={selectedRoundId}
              onSelect={setPickedRoundId}
            />
          )}
        </section>
        {selectedEntry ? (
          <InputSummary
            entry={selectedEntry}
            rounds={rounds}
            variantsByRoundId={variantsByRoundId}
            workspaceId={route.workspaceId}
            navigate={navigate}
          />
        ) : null}
      </div>
    </ScreenFrame>
  );
}

// === PRIVATE HELPERS ===

function QueryProblem({ queries }: { queries: readonly QueryState<unknown>[] }) {
  const failed = queries.find((state) => state.status === "failed");
  if (failed?.status !== "failed") {
    return (
      <p className={styles.quiet} role="status">
        Loading rounds…
      </p>
    );
  }
  const code = failed.error.code === "not-found" ? "E-404 · NOT FOUND" : "E-112 · LOAD FAILED";
  return (
    <StatusMessage code={code} role="alert">
      {failed.error.message}
    </StatusMessage>
  );
}
