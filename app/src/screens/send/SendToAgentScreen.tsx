import { ROUND_DIRECTIONS, type RoundDirection, roundDirectionFor } from "@session/contract";
import { Button, Chip, GlassPanel, StatusMessage, Textarea } from "@ui";
import { type ReactNode, useState } from "react";
import { asId, type RoundId, type WorkspaceId } from "../../domain/ids";
import { fail, succeed } from "../../domain/result";
import type { Round } from "../../domain/studio.types";
import { RouteLink } from "../../routing/RouteLink";
import { useStudioMutation } from "../../services/useStudioMutation";
import { useStudioQuery } from "../../services/useStudioQuery";
import { ScreenFrame } from "../../shell/ScreenFrame";
import { roundTrail } from "../../shell/trail";
import type { ScreenProps } from "../screen.types";
import { hasNotePreset, notePresetsFor, toggleNotePreset } from "./notePresets";
import styles from "./SendToAgentScreen.module.css";

// === PUBLIC API ===

/**
 * Hands a ready round back to the agent: every mark and judgment on it, plus an optional note on the
 * whole round and an optional direction for the next one. Sending locks the round; the agent reads it with its feedback tool and renders the next one.
 */
export function SendToAgentScreen({ route, navigate }: ScreenProps<"send">) {
  const workspaceId = asId<WorkspaceId>(route.workspaceId);
  const roundId = asId<RoundId>(route.roundId);
  const data = useStudioQuery(
    async (repository) => {
      const rounds = await repository.listRounds(workspaceId);
      if (!rounds.ok) {
        return rounds;
      }
      const round = rounds.value.find((candidate) => candidate.id === roundId);
      if (!round) {
        return fail("not-found", `Round ${roundId} is not in this session.`);
      }
      const workspace = await repository.getWorkspace(workspaceId);
      if (!workspace.ok) {
        return workspace;
      }
      const regions = await repository.listRegions({ workspaceId });
      const judgments = await repository.listJudgments({ workspaceId });
      if (!regions.ok) {
        return regions;
      }
      if (!judgments.ok) {
        return judgments;
      }
      const regionIds = new Set(
        regions.value.filter((region) => region.roundId === roundId).map((region) => region.id),
      );
      return succeed({
        sessionName: workspace.value.name,
        round,
        nextRound: rounds.value.find((candidate) => candidate.number === round.number + 1) ?? null,
        regionCount: regionIds.size,
        judgmentCount: judgments.value.filter((judgment) => regionIds.has(judgment.regionId)).length,
      });
    },
    [workspaceId, roundId],
  );
  const frame = (children: ReactNode) => (
    <ScreenFrame
      title="Send to agent"
      trail={roundTrail(
        route.workspaceId,
        route.roundId,
        data.status === "ready" ? data.value.sessionName : undefined,
      )}
      navigate={navigate}
    >
      <GlassPanel className={styles.panel}>{children}</GlassPanel>
    </ScreenFrame>
  );

  if (data.status === "loading") {
    return frame(<p role="status">Loading the round…</p>);
  }
  if (data.status === "failed") {
    return frame(
      <StatusMessage code="E · COULD NOT LOAD" markShape="diamond-outline" role="alert">
        {data.error.message}
      </StatusMessage>,
    );
  }
  const { round, nextRound, regionCount, judgmentCount } = data.value;
  if (round.status === "judged") {
    return frame(
      <div className={styles.form}>
        <StatusMessage code="STATUS · SENT" role="status">
          {nextRound
            ? `R${round.number} is with the agent, and it has started R${nextRound.number}.`
            : `R${round.number} is with the agent. Its next round appears here on its own once the agent starts it.`}
          {round.personNote ? ` Your note: “${round.personNote}”` : ""}
          {round.nextDirection ? ` Direction: ${roundDirectionFor(round.nextDirection).label}.` : ""}
        </StatusMessage>
        {nextRound ? (
          <RouteLink
            to={{ name: "sheet", workspaceId: route.workspaceId, roundId: nextRound.id }}
            navigate={navigate}
          >
            {`Open R${nextRound.number} →`}
          </RouteLink>
        ) : null}
      </div>,
    );
  }
  return frame(<SendForm round={round} regionCount={regionCount} judgmentCount={judgmentCount} />);
}

// === PRIVATE HELPERS ===

function SendForm({
  round,
  regionCount,
  judgmentCount,
}: {
  round: Round;
  regionCount: number;
  judgmentCount: number;
}) {
  const [note, setNote] = useState("");
  // Kept apart from the note, so choosing, changing or clearing a direction never touches what was typed.
  const [direction, setDirection] = useState<RoundDirection | null>(null);
  const { state, run } = useStudioMutation();

  if (round.status === "rendering") {
    return (
      <StatusMessage code="STATUS · RENDERING" role="status">
        {`The agent is still rendering R${round.number}. You can send it once every design is in.`}
      </StatusMessage>
    );
  }
  const presets = notePresetsFor(round.inputs.brief.maxVariants);
  const hasNothingToPolish = direction === "polish" && note.trim() === "" && judgmentCount === 0;
  const send = () =>
    void run((repository) =>
      repository.judgeRound(round.id, { personNote: note.trim() === "" ? null : note, direction }),
    );
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <p className={styles.counts}>
        {String(regionCount).padStart(2, "0")} MARKS · {String(judgmentCount).padStart(2, "0")} JUDGMENTS
      </p>
      <p>
        The agent reads every mark and judgment on this round, your note if you add one, and the direction if
        you choose one. The round then locks; new marks go on the next round.
      </p>
      <Textarea
        label="Note on the whole round (optional)"
        hint="For example what is closest, or what to try next."
        value={note}
        onValueChange={setNote}
        rows={4}
      />
      <fieldset className={styles.presets}>
        <legend className={styles.presetsLegend}>ADD TO THE NOTE</legend>
        {presets.map((preset) => {
          const isInNote = hasNotePreset(note, preset);
          return (
            <Chip
              key={preset.label}
              isSelected={isInNote}
              title={preset.text}
              onClick={() => setNote(toggleNotePreset(note, preset, presets))}
            >
              {preset.label}
            </Chip>
          );
        })}
      </fieldset>
      <fieldset className={styles.directions}>
        <legend className={styles.presetsLegend}>DIRECTION FOR THE NEXT ROUND (OPTIONAL)</legend>
        {ROUND_DIRECTIONS.map(({ id, label, instruction }) => (
          <label key={id} className={styles.direction}>
            <input
              type="radio"
              name="next-direction"
              value={id}
              checked={direction === id}
              onChange={() => setDirection(id)}
            />
            <span className={styles.directionLabel}>{label}</span>
            <span className={styles.directionInstruction}>{instruction}</span>
          </label>
        ))}
        <div className={styles.directionFooter}>
          <span className={styles.directionInstruction}>
            {direction
              ? "This outranks the agent's reading of your ratings. Your note outranks it."
              : "None chosen: the agent decides how widely to explore from your ratings."}
          </span>
          <Chip disabled={direction === null} onClick={() => setDirection(null)}>
            Clear direction
          </Chip>
        </div>
      </fieldset>
      {hasNothingToPolish ? (
        <StatusMessage code="CHECK · NOTHING TO POLISH" markShape="diamond-outline" role="status">
          Polish changes only what your notes ask to be corrected, and this round has no note and no
          judgments. Sent like this, the agent will ask you what to correct. Add a note or a judgment, or
          choose another direction.
        </StatusMessage>
      ) : null}
      {state.status === "failed" ? (
        <StatusMessage code="E · NOT SENT" markShape="diamond-outline" role="alert">
          {state.error.message}
        </StatusMessage>
      ) : null}
      <div className={styles.actions}>
        <Button type="submit" glyph="→" disabled={state.status === "saving"}>
          {state.status === "saving" ? "Sending…" : "Send to agent"}
        </Button>
      </div>
    </form>
  );
}
