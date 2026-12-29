import { Button, Segmented, Textarea } from "@ui";
import { useEffect, useRef, useState } from "react";
import type { Reference, Round, Variant } from "../domain/studio.types";
import { RouteLink } from "../routing/RouteLink";
import type { Navigate } from "../routing/useRoute";
import { formatDayMonthTime } from "../screens/history/formatDate";
import { useStudioServices } from "../services/StudioServices";
import { useStudioMutation } from "../services/useStudioMutation";
import { roundDirectoryOf, variantIdOf } from "../session/sessionMapping";
import styles from "./References.module.css";
import { describeArrival, describeFirstRound, describeReference } from "./referenceLabels";

// === PUBLIC API ===

export interface ReferenceCardProps {
  reference: Reference;
  rounds: readonly Round[];
  variants: readonly Variant[];
  navigate: Navigate;
  /** Brought into view and marked. */
  isFocused: boolean;
  onOpen(): void;
}

export const ROLE_OPTIONS = [
  { value: "guide", label: "GUIDE" },
  { value: "fixed", label: "FIXED" },
];

/**
 * One reference: its image, the person's note in full, when and how it arrived and which round first had it.
 * The person edits the note and the role here, and retires or restores it; each applies from the next round.
 */
export function ReferenceCard({
  reference,
  rounds,
  variants,
  navigate,
  isFocused,
  onOpen,
}: ReferenceCardProps) {
  const { repository } = useStudioServices();
  const mutation = useStudioMutation();
  const [isEditing, setIsEditing] = useState(false);
  const itemRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (isFocused) {
      // Absent where there is no layout (tests).
      itemRef.current?.scrollIntoView?.({ block: "center" });
    }
  }, [isFocused]);

  const sourceVariant = variantOf(reference, repository.sessionId, variants);
  const isSaving = mutation.state.status === "saving";
  const setRetired = (isRetired: boolean) =>
    void mutation.run((repo) =>
      repo.updateReference(reference.id, { role: reference.role, note: reference.note, isRetired }),
    );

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
      {isEditing ? (
        <ReferenceEditForm reference={reference} onClose={() => setIsEditing(false)} />
      ) : (
        <div className={styles.details}>
          {reference.note ? (
            <p className={styles.note}>
              <span className={styles.label}>YOUR NOTE</span> {reference.note}
            </p>
          ) : (
            <p className={styles.label}>NO NOTE</p>
          )}
          <p className={styles.label}>
            ADDED {formatDayMonthTime(reference.addedAt)} ·{" "}
            {sourceVariant ? (
              <>
                A VARIANT ·{" "}
                <RouteLink
                  className={styles.sourceLink}
                  to={{
                    name: "inspect",
                    workspaceId: repository.sessionId,
                    roundId: sourceVariant.roundId,
                    variantId: sourceVariant.id,
                  }}
                  navigate={navigate}
                >
                  {variantName(reference, sourceVariant)}
                </RouteLink>
              </>
            ) : (
              describeArrival(reference, repository.sessionId)
            )}
          </p>
          <p className={styles.label}>{describeFirstRound(reference, rounds)}</p>
          <div className={styles.actions}>
            {reference.isRetired ? (
              <Button
                variant="secondary"
                disabled={isSaving}
                aria-label={`Restore ${reference.id}`}
                onClick={() => setRetired(false)}
              >
                RESTORE
              </Button>
            ) : (
              <>
                <Button
                  variant="secondary"
                  aria-label={`Edit ${reference.id}`}
                  onClick={() => setIsEditing(true)}
                >
                  EDIT
                </Button>
                <Button
                  variant="text"
                  disabled={isSaving}
                  aria-label={`Retire ${reference.id}`}
                  onClick={() => setRetired(true)}
                >
                  RETIRE
                </Button>
              </>
            )}
          </div>
          {mutation.state.status === "failed" ? (
            <p className={styles.fault} role="alert">
              Not saved. {mutation.state.error.message}
            </p>
          ) : null}
        </div>
      )}
    </li>
  );
}

// === PRIVATE HELPERS ===

/** The variant of this session a reference was made from, when it is still there. */
function variantOf(
  reference: Reference,
  sessionId: string,
  variants: readonly Variant[],
): Variant | undefined {
  const { provenance } = reference;
  if (provenance.kind !== "variant" || provenance.session !== sessionId) {
    return undefined;
  }
  const id = variantIdOf(roundDirectoryOf(provenance.round), provenance.variantFileId);
  return variants.find((variant) => variant.id === id);
}

/** "R2 V-03", as the variant is named everywhere else. */
function variantName(reference: Reference, variant: Variant): string {
  const round = reference.provenance.kind === "variant" ? reference.provenance.round : 0;
  return `R${round} V-${String(variant.number).padStart(2, "0")}`;
}

/** The note and the role of one reference. The draft is kept when a save fails, so the person can retry. */
function ReferenceEditForm({ reference, onClose }: { reference: Reference; onClose(): void }) {
  const mutation = useStudioMutation();
  const [note, setNote] = useState(reference.note ?? "");
  const [role, setRole] = useState(reference.role);
  const isSaving = mutation.state.status === "saving";

  async function save() {
    const saved = await mutation.run((repository) =>
      repository.updateReference(reference.id, { role, note, isRetired: reference.isRetired }),
    );
    if (saved.ok) {
      onClose();
    }
  }

  return (
    <form
      className={styles.details}
      aria-label={`Edit ${reference.id}`}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <Textarea
        label="Your note"
        hint="In your own words. The agent reads it before the next round."
        value={note}
        onValueChange={setNote}
        rows={3}
        autoFocus
      />
      <Segmented
        aria-label="Role"
        options={ROLE_OPTIONS}
        value={role}
        onValueChange={(value) => setRole(value === "fixed" ? "fixed" : "guide")}
      />
      <p className={styles.label}>
        {role === "fixed" ? "APPEARS UNALTERED IN EVERY VARIANT" : "STEERS THE LOOK"} · FROM THE NEXT ROUND
      </p>
      <div className={styles.actions}>
        <Button type="submit" disabled={isSaving}>
          {isSaving ? "SAVING…" : "SAVE"}
        </Button>
        <Button type="button" variant="text" onClick={onClose}>
          CANCEL
        </Button>
      </div>
      {mutation.state.status === "failed" ? (
        <p className={styles.fault} role="alert">
          Not saved. {mutation.state.error.message}
        </p>
      ) : null}
    </form>
  );
}
