import { roundDirectionFor } from "@session/contract";
import { Button } from "@ui";
import type { RoundId } from "../../domain/ids";
import { polarityOf } from "../../domain/polarity";
import type { JudgmentSnapshot, Round, Variant } from "../../domain/studio.types";
import { RouteLink } from "../../routing/RouteLink";
import type { Navigate } from "../../routing/useRoute";
import { formatDayMonthTime } from "./formatDate";
import styles from "./history.module.css";
import { JudgmentCrop } from "./JudgmentCrop";
import { type LineageEntry, relationOfSource, type SourceRelation } from "./lineage";
import { roundLabel, roundLabelWithName, variantLabel } from "./roundsWithVariants";

// === PUBLIC API ===

export interface InputSummaryProps {
  entry: LineageEntry;
  rounds: readonly Round[];
  variantsByRoundId: ReadonlyMap<RoundId, readonly Variant[]>;
  workspaceId: string;
  navigate: Navigate;
}

/** What the agent did in a round and the judgments it acted on, as committed: not today's wording of notes and categories. */
export function InputSummary({ entry, rounds, variantsByRoundId, workspaceId, navigate }: InputSummaryProps) {
  const { round } = entry;
  const { inputs } = round;
  const selectedCount = inputs.selectedJudgments.length;
  const sheetRoute = { name: "sheet", workspaceId, roundId: round.id } as const;
  return (
    <section className={styles.summary} aria-label={`${roundLabel(round)} summary`}>
      <header className={styles.summaryHeader}>
        <span className={styles.summaryTitle}>{roundLabel(round)} · SUMMARY</span>
        <span className={styles.summaryStamp}>
          {round.status.toUpperCase()} · {formatDayMonthTime(round.createdAt)}
        </span>
      </header>
      <div className={styles.summaryBody}>
        <dl className={styles.facts}>
          <dt>AGENT SUMMARY</dt>
          <dd>{round.summary ?? "The agent is still rendering this round."}</dd>
          <dt>YOUR NOTE</dt>
          <dd>{round.personNote ?? "None"}</dd>
          <dt>DIRECTION</dt>
          <dd>{round.nextDirection ? roundDirectionFor(round.nextDirection).label : "None"}</dd>
          <dt>VARIANT LIMIT</dt>
          <dd className={styles.mono}>{inputs.requestedCount}</dd>
          {entry.previousRound ? (
            <>
              <dt>MADE FROM</dt>
              <dd>
                <RouteLink
                  to={{ name: "sheet", workspaceId, roundId: entry.previousRound.id }}
                  navigate={navigate}
                >
                  {roundLabelWithName(entry.previousRound)} ↗
                </RouteLink>
              </dd>
            </>
          ) : null}
        </dl>
        <h3 className={styles.judgmentsHeading}>
          JUDGMENTS ACTED ON · {String(selectedCount).padStart(2, "0")}
        </h3>
        {inputs.selectedJudgments.length === 0 ? (
          <p className={styles.quiet}>None. This round did not respond to earlier judgments.</p>
        ) : (
          <ul className={styles.judgmentList}>
            {inputs.selectedJudgments.map((snapshot) => (
              <SentJudgment
                key={snapshot.judgmentId}
                snapshot={snapshot}
                round={round}
                rounds={rounds}
                variantsByRoundId={variantsByRoundId}
                workspaceId={workspaceId}
                navigate={navigate}
              />
            ))}
          </ul>
        )}
      </div>
      <footer className={styles.summaryActions}>
        <Button glyph="→" onClick={() => navigate(sheetRoute)}>
          Open sheet
        </Button>
      </footer>
    </section>
  );
}

// === PRIVATE HELPERS ===

interface SentJudgmentProps {
  snapshot: JudgmentSnapshot;
  round: Round;
  rounds: readonly Round[];
  variantsByRoundId: ReadonlyMap<RoundId, readonly Variant[]>;
  workspaceId: string;
  navigate: Navigate;
}

function SentJudgment({
  snapshot,
  round,
  rounds,
  variantsByRoundId,
  workspaceId,
  navigate,
}: SentJudgmentProps) {
  const { source } = snapshot;
  const sourceRound = rounds.find((candidate) => candidate.id === source.roundId);
  const variant = variantsByRoundId
    .get(source.roundId)
    ?.find((candidate) => candidate.id === source.variantId);
  const relation = relationOfSource(rounds, round, source.roundId);
  const category = snapshot.category?.name ?? "Uncategorised";
  const note = snapshot.note ? ` · “${snapshot.note}”` : "";
  return (
    <li className={styles.sentJudgment}>
      <JudgmentCrop variant={variant} brief={sourceRound?.inputs.brief} rect={source.rect} widthPx={60} />
      <div className={styles.sentText}>
        <div className={styles.sentTitle}>{`${polarityMark(snapshot)} ${category}${note}`}</div>
        <div className={styles.sentMeta}>
          {variant ? (
            <RouteLink
              to={{ name: "inspect", workspaceId, roundId: source.roundId, variantId: source.variantId }}
              navigate={navigate}
              aria-label={`Inspect ${variantLabel(variant)} in ${sourceRound ? roundLabel(sourceRound) : "its round"}`}
            >
              {variantLabel(variant)} · {sourceRound ? roundLabel(sourceRound) : "ROUND REMOVED"} ·{" "}
              {describeRelation(relation)} ↗
            </RouteLink>
          ) : (
            "VARIANT NO LONGER EXISTS · SHOWN AS SENT"
          )}
        </div>
      </div>
    </li>
  );
}

function polarityMark(snapshot: JudgmentSnapshot): string {
  const polarity = polarityOf(snapshot.rating);
  const sign = polarity === "negative" ? "−" : polarity === "positive" ? "+" : "○";
  return polarity === "unrated" ? `${sign} Unrated` : `${sign} ${snapshot.rating}★`;
}

function describeRelation(relation: SourceRelation): string {
  const descriptions: Record<SourceRelation, string> = {
    "same-round": "THIS ROUND",
    previous: "PREVIOUS ROUND",
    earlier: "EARLIER ROUND",
  };
  return descriptions[relation];
}
