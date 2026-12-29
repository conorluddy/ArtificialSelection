import { useEffect, useRef, useState } from "react";
import type { Reference, Round } from "../domain/studio.types";
import { RouteLink } from "../routing/RouteLink";
import type { Navigate } from "../routing/useRoute";
import { formatDayMonthTime } from "../screens/history/formatDate";
import styles from "./References.module.css";
import { ReferenceViewer } from "./ReferenceViewer";

// === PUBLIC API ===

export interface ReferenceGroupsProps {
  references: readonly Reference[];
  /** The session's rounds, to say which was the first to be started with each reference. */
  rounds: readonly Round[];
  /** Brought into view and marked when the page opens: the reference a thumbnail led here from. */
  focusedReferenceId?: string | undefined;
}

/**
 * The session's references in full, grouped: fixed ones appear unaltered in every variant, guides steer the
 * look. Each opens at full size over the list, which stays where it was scrolled to.
 */
export function ReferenceGroups({ references, rounds, focusedReferenceId }: ReferenceGroupsProps) {
  const [openReferenceId, setOpenReferenceId] = useState<string | null>(null);
  const openReference = references.find((reference) => reference.id === openReferenceId);
  if (references.length === 0) {
    return null;
  }
  return (
    <div className={styles.groups}>
      {GROUPS.map(({ role, title }) => {
        const inGroup = references.filter((reference) => reference.role === role);
        return inGroup.length === 0 ? null : (
          <section key={role} aria-label={`${role} references`}>
            <h3 className={styles.groupTitle}>{title}</h3>
            <ul className={styles.list}>
              {inGroup.map((reference) => (
                <ReferenceCard
                  key={reference.id}
                  reference={reference}
                  rounds={rounds}
                  isFocused={reference.id === focusedReferenceId}
                  onOpen={() => setOpenReferenceId(reference.id)}
                />
              ))}
            </ul>
          </section>
        );
      })}
      {openReference ? (
        <ReferenceViewer
          imageUrl={openReference.imageUrl}
          label={describeReference(openReference)}
          title={openReference.id}
          onClose={() => setOpenReferenceId(null)}
        />
      ) : null}
    </div>
  );
}

export interface ReferenceStripProps {
  references: readonly Reference[];
  workspaceId: string;
  navigate: Navigate;
}

/** A small row of thumbnails for the sheet heading; each leads to that reference in full. */
export function ReferenceStrip({ references, workspaceId, navigate }: ReferenceStripProps) {
  if (references.length === 0) {
    return null;
  }
  return (
    <ul className={styles.strip} aria-label="References">
      {references.map((reference) => (
        <li key={reference.id}>
          <RouteLink
            className={styles.stripLink}
            to={{ name: "references", workspaceId, referenceId: reference.id }}
            navigate={navigate}
            title={reference.note ?? undefined}
            aria-label={reference.isImage ? undefined : describeReference(reference)}
          >
            {reference.isImage ? (
              <img className={styles.thumbnail} src={reference.imageUrl} alt={describeReference(reference)} />
            ) : (
              <span className={styles.fileThumbnail} aria-hidden="true">
                FILE
              </span>
            )}
          </RouteLink>
        </li>
      ))}
    </ul>
  );
}

/** "Since R2", or that no round has been started since the reference was added. */
export function describeFirstRound(reference: Reference, rounds: readonly Round[]): string {
  const addedAt = Date.parse(reference.addedAt);
  const first = [...rounds]
    .sort((left, right) => left.number - right.number)
    .find((round) => Date.parse(round.createdAt) >= addedAt);
  return first
    ? `THE AGENT HAS HAD IT SINCE R${first.number}`
    : "NO ROUND HAS BEEN STARTED SINCE IT WAS ADDED";
}

// === PRIVATE HELPERS ===

const GROUPS = [
  { role: "fixed", title: "FIXED · APPEARS UNALTERED" },
  { role: "guide", title: "GUIDES · STEER THE LOOK" },
] as const;

interface ReferenceCardProps {
  reference: Reference;
  rounds: readonly Round[];
  isFocused: boolean;
  onOpen(): void;
}

function ReferenceCard({ reference, rounds, isFocused, onOpen }: ReferenceCardProps) {
  const itemRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (isFocused) {
      // Absent where there is no layout (tests).
      itemRef.current?.scrollIntoView?.({ block: "center" });
    }
  }, [isFocused]);
  return (
    <li ref={itemRef} className={styles.item} data-focused={isFocused || undefined}>
      {reference.isImage ? (
        <button
          type="button"
          className={styles.open}
          onClick={onOpen}
          aria-label={`Open ${reference.id} at full size`}
        >
          <img className={styles.image} src={reference.imageUrl} alt={describeReference(reference)} />
        </button>
      ) : (
        <p className={styles.file}>
          <span className={styles.label}>FILE · NO PREVIEW</span> {reference.fileName}
        </p>
      )}
      <div className={styles.details}>
        {reference.note ? (
          <p className={styles.note}>
            <span className={styles.label}>YOUR NOTE</span> {reference.note}
          </p>
        ) : (
          <p className={styles.label}>NO NOTE</p>
        )}
        <p className={styles.label}>
          ADDED {formatDayMonthTime(reference.addedAt)} · {describeArrival(reference)}
        </p>
        <p className={styles.label}>{describeFirstRound(reference, rounds)}</p>
      </div>
    </li>
  );
}

function describeArrival(reference: Reference): string {
  switch (reference.provenance.kind) {
    case "file":
      return "A FILE THE AGENT WAS GIVEN";
  }
}

function describeReference(reference: Reference): string {
  const role = reference.role === "fixed" ? "Fixed reference" : "Guide reference";
  return `${role}: ${reference.id}${reference.note ? `. Your note: ${reference.note}` : ""}`;
}
