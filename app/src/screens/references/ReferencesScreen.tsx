import { GlassPanel, StatusMessage } from "@ui";
import { BriefSummary } from "../../components/BriefSummary";
import { ReferenceGroups } from "../../components/References";
import { asId, type WorkspaceId } from "../../domain/ids";
import { succeed } from "../../domain/result";
import { useStudioQuery } from "../../services/useStudioQuery";
import { ScreenFrame } from "../../shell/ScreenFrame";
import { sessionTrail } from "../../shell/trail";
import type { ScreenProps } from "../screen.types";
import styles from "./ReferencesScreen.module.css";

// === PUBLIC API ===

const TITLE = "Brief and references";

/**
 * What the agent was told to aim at, reachable from every screen of a session (PRD-0014): the brief, read-only,
 * and every reference at a readable size with the person's note, when it was added and which round first had it.
 */
export function ReferencesScreen({ route, navigate }: ScreenProps<"references">) {
  const workspaceId = asId<WorkspaceId>(route.workspaceId);
  const query = useStudioQuery(
    async (repository) => {
      const [workspace, rounds] = await Promise.all([
        repository.getWorkspace(workspaceId),
        repository.listRounds(workspaceId),
      ]);
      if (!workspace.ok) {
        return workspace;
      }
      return rounds.ok ? succeed({ workspace: workspace.value, rounds: rounds.value }) : rounds;
    },
    [workspaceId],
  );

  if (query.status === "loading") {
    return (
      <ScreenFrame title={TITLE} navigate={navigate} hasReferencesLink={false}>
        <p role="status">Loading the brief…</p>
      </ScreenFrame>
    );
  }
  if (query.status === "failed") {
    return (
      <ScreenFrame title={TITLE} navigate={navigate} hasReferencesLink={false}>
        <StatusMessage code="E · COULD NOT LOAD" markShape="diamond-outline" role="alert">
          {query.error.message}
        </StatusMessage>
      </ScreenFrame>
    );
  }
  const { workspace, rounds } = query.value;
  return (
    <ScreenFrame
      title={TITLE}
      trail={sessionTrail(route.workspaceId, workspace.name)}
      navigate={navigate}
      hasReferencesLink={false}
    >
      <GlassPanel className={styles.panel}>
        <section className={styles.section} aria-labelledby="brief-heading">
          <h2 id="brief-heading" className={styles.heading}>
            Brief
          </h2>
          <BriefSummary brief={workspace.brief} />
        </section>
        <section className={styles.section} aria-labelledby="references-heading">
          <h2 id="references-heading" className={styles.heading}>
            References · {workspace.references.length}
          </h2>
          {workspace.references.length === 0 ? (
            <p className={styles.empty}>
              This session has no references. Give your agent a file and it can add one.
            </p>
          ) : (
            <ReferenceGroups
              references={workspace.references}
              rounds={rounds}
              focusedReferenceId={route.referenceId}
            />
          )}
        </section>
      </GlassPanel>
    </ScreenFrame>
  );
}
