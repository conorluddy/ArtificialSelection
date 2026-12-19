import { GlassPanel, StatusMessage } from "@ui";
import { useEffect } from "react";
import { ReferenceGroups } from "../../components/References";
import { asId, type WorkspaceId } from "../../domain/ids";
import { succeed } from "../../domain/result";
import { useStudioQuery } from "../../services/useStudioQuery";
import { ScreenFrame } from "../../shell/ScreenFrame";
import type { ScreenProps } from "../screen.types";
import styles from "./SessionScreen.module.css";

// === PUBLIC API ===

/**
 * Where a session opens: the latest round's sheet once the agent has started one, otherwise the brief
 * and a note that the agent is working. The page fills in by itself when the first round appears.
 */
export function SessionScreen({ route, navigate }: ScreenProps<"session">) {
  const workspaceId = asId<WorkspaceId>(route.workspaceId);
  const session = useStudioQuery(
    async (repository) => {
      const [workspace, rounds] = await Promise.all([
        repository.getWorkspace(workspaceId),
        repository.listRounds(workspaceId),
      ]);
      if (!workspace.ok) {
        return workspace;
      }
      return rounds.ok
        ? succeed({ workspace: workspace.value, latestRound: rounds.value.at(-1) ?? null })
        : rounds;
    },
    [workspaceId],
  );
  const latestRoundId = session.status === "ready" ? session.value.latestRound?.id : undefined;

  useEffect(() => {
    if (latestRoundId) {
      navigate({ name: "sheet", workspaceId: route.workspaceId, roundId: latestRoundId }, { replace: true });
    }
  }, [latestRoundId, navigate, route.workspaceId]);

  if (session.status === "failed") {
    return (
      <ScreenFrame title={route.workspaceId} navigate={navigate}>
        <StatusMessage code="E · COULD NOT LOAD" markShape="diamond-outline" role="alert">
          {session.error.message}
        </StatusMessage>
      </ScreenFrame>
    );
  }
  if (session.status === "loading" || latestRoundId) {
    return (
      <ScreenFrame title={route.workspaceId} navigate={navigate}>
        <p role="status">Opening the session…</p>
      </ScreenFrame>
    );
  }
  const { brief, name, references } = session.value.workspace;
  return (
    <ScreenFrame title={name} navigate={navigate}>
      <GlassPanel className={styles.panel}>
        <StatusMessage code="STATUS · WAITING FOR ROUND 1" role="status">
          The agent has the brief and is preparing the first round. Designs appear here as they are rendered.
        </StatusMessage>
        <dl className={styles.brief} aria-label="Brief">
          <dt>DIRECTION</dt>
          <dd>{brief.direction}</dd>
          <dt>COPY</dt>
          <dd>
            {brief.requiredCopy.length === 0 ? (
              "None"
            ) : (
              <ul className={styles.copy}>
                {brief.requiredCopy.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </dd>
          <dt>CANVAS</dt>
          <dd>
            {brief.canvas.widthPx} × {brief.canvas.heightPx} PX · UP TO {brief.maxVariants} PER ROUND
          </dd>
        </dl>
        <ReferenceGroups references={references} />
      </GlassPanel>
    </ScreenFrame>
  );
}
