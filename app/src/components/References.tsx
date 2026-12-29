import { useState } from "react";
import type { Reference, Round, Variant } from "../domain/studio.types";
import { RouteLink } from "../routing/RouteLink";
import type { Navigate } from "../routing/useRoute";
import { AddReference } from "./AddReference";
import { ReferenceCard } from "./ReferenceCard";
import styles from "./References.module.css";
import { ReferenceViewer } from "./ReferenceViewer";
import { describeReference } from "./referenceLabels";

// === PUBLIC API ===

export interface SessionReferencesProps {
  references: readonly Reference[];
  /** The session's rounds, to say which was the first to be started with each reference. */
  rounds: readonly Round[];
  /** Brought into view and marked when the page opens: the reference a thumbnail led here from. */
  focusedReferenceId?: string | undefined;
  /** The session's variants, to name a reference that was one by its number on the sheet and link to it. */
  variants?: readonly Variant[] | undefined;
  navigate: Navigate;
}

/**
 * The session's references in full, and where the person adds, edits, retires and restores them (PRD-0014).
 * Grouped: fixed ones appear unaltered in every variant, guides steer the look, retired ones are kept but no
 * longer followed. Each opens at full size over the list, which stays where it was scrolled to.
 */
export function SessionReferences({
  references,
  rounds,
  focusedReferenceId,
  variants = [],
  navigate,
}: SessionReferencesProps) {
  const [openReferenceId, setOpenReferenceId] = useState<string | null>(null);
  // The reference an add turned out to be already: marked in the list in place of the one the address names.
  const [existingReferenceId, setExistingReferenceId] = useState<string | null>(null);
  const openReference = references.find((reference) => reference.id === openReferenceId);
  const markedId = existingReferenceId ?? focusedReferenceId;
  return (
    <div className={styles.groups}>
      <AddReference onAlreadyAdded={setExistingReferenceId} />
      {references.length === 0 ? <p className={styles.empty}>This session has no references yet.</p> : null}
      {GROUPS.map(({ key, title }) => {
        const inGroup = references.filter((reference) => groupOf(reference) === key);
        return inGroup.length === 0 ? null : (
          <section key={key} aria-label={`${key} references`}>
            <h3 className={styles.groupTitle}>{title}</h3>
            <ul className={styles.list}>
              {inGroup.map((reference) => (
                <ReferenceCard
                  key={reference.id}
                  reference={reference}
                  rounds={rounds}
                  variants={variants}
                  navigate={navigate}
                  isFocused={reference.id === markedId}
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

/** A small row of thumbnails for the sheet heading: the references in use, each leading to itself in full. */
export function ReferenceStrip({ references, workspaceId, navigate }: ReferenceStripProps) {
  const inUse = references.filter((reference) => !reference.isRetired);
  if (inUse.length === 0) {
    return null;
  }
  return (
    <ul className={styles.strip} aria-label="References">
      {inUse.map((reference) => (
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

// === PRIVATE HELPERS ===

const GROUPS = [
  { key: "fixed", title: "FIXED · APPEARS UNALTERED" },
  { key: "guide", title: "GUIDES · STEER THE LOOK" },
  { key: "retired", title: "RETIRED · KEPT, NO LONGER FOLLOWED" },
] as const;

function groupOf(reference: Reference): (typeof GROUPS)[number]["key"] {
  return reference.isRetired ? "retired" : reference.role;
}
