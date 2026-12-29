import { GlassPanel, StatusMessage } from "@ui";
import { BriefSummary } from "../../components/BriefSummary";
import { SessionReferences } from "../../components/References";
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
 * The person adds, edits, retires and restores references here.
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
      if (!rounds.ok) {
        return rounds;
      }
      // Every variant, to name a reference that was one and link back to it.
      const listed = await Promise.all(rounds.value.map((round) => repository.listVariants(round.id)));
      const variants = listed.flatMap((variantsOfRound) => (variantsOfRound.ok ? variantsOfRound.value : []));
      return succeed({ workspace: workspace.value, rounds: rounds.value, variants });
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
  const { workspace, rounds, variants } = query.value;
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
            References · {workspace.references.filter((reference) => !reference.isRetired).length}
          </h2>
          <SessionReferences
            references={workspace.references}
            rounds={rounds}
            variants={variants}
            navigate={navigate}
            focusedReferenceId={route.referenceId}
          />
        </section>
      </GlassPanel>
    </ScreenFrame>
  );
}
