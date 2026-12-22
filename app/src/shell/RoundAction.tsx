import { Button } from "@ui";
import { asId, type WorkspaceId } from "../domain/ids";
import { succeed } from "../domain/result";
import { RouteLink } from "../routing/RouteLink";
import type { Navigate } from "../routing/useRoute";
import { useStudioQuery } from "../services/useStudioQuery";
import styles from "./RoundAction.module.css";

// === PUBLIC API ===

export interface RoundActionProps {
  workspaceId: string;
  /** The round the screen shows; omitted means the session's latest round. */
  roundId?: string;
  navigate: Navigate;
}

/**
 * How a round ends, docked in the corner of every screen within it: Send to agent while ready, then SENT TO AGENT and the next round once
 * the agent has made it. Nothing while the round renders.
 */
export function RoundAction({ workspaceId, roundId, navigate }: RoundActionProps) {
  const query = useStudioQuery(
    async (repository) => {
      const rounds = await repository.listRounds(asId<WorkspaceId>(workspaceId));
      return rounds.ok ? succeed(rounds.value) : rounds;
    },
    [workspaceId],
  );
  if (query.status !== "ready") {
    return null;
  }
  const rounds = query.value;
  const round = roundId ? rounds.find((candidate) => candidate.id === roundId) : rounds.at(-1);
  if (!round) {
    return null;
  }
  if (round.status === "ready") {
    return (
      <Button glyph="→" onClick={() => navigate({ name: "send", workspaceId, roundId: round.id })}>
        Send to agent
      </Button>
    );
  }
  if (round.status !== "judged") {
    return null;
  }
  const nextRound = rounds.find(
    (candidate) => candidate.parent.kind === "round" && candidate.parent.roundId === round.id,
  );
  return (
    <>
      <span className={styles.label}>SENT TO AGENT</span>
      {nextRound ? (
        <RouteLink
          className={styles.link}
          to={{ name: "sheet", workspaceId, roundId: nextRound.id }}
          navigate={navigate}
        >
          Next round R{nextRound.number} →
        </RouteLink>
      ) : null}
    </>
  );
}
