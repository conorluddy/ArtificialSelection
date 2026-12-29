import { Button, Segmented, Textarea } from "@ui";
import { useState } from "react";
import type { Reference, Variant } from "../domain/studio.types";
import { RouteLink } from "../routing/RouteLink";
import type { Navigate } from "../routing/useRoute";
import { useStudioMutation } from "../services/useStudioMutation";
import type { AddedReference } from "../session/repository.types";
import { ROLE_OPTIONS } from "./ReferenceCard";
import styles from "./UseAsReference.module.css";
import { useModalDialog } from "./useModalDialog";

// === PUBLIC API ===

export interface UseAsReferenceProps {
  variant: Variant;
  /** How the variant is named on screen, with its round: "R2 V-03". */
  label: string;
  workspaceId: string;
  navigate: Navigate;
}

/**
 * "Use as reference": makes a variant a reference of the session, with the role and note the person gives, so
 * the agent aims at it in later rounds (PRD-0014). The button opens a dialog; nothing is saved until Add.
 */
export function UseAsReference(props: UseAsReferenceProps) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        aria-label={`Use ${props.label} as reference`}
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      >
        Use as reference
      </Button>
      {isOpen ? <UseAsReferenceDialog {...props} onClose={() => setIsOpen(false)} /> : null}
    </>
  );
}

// === PRIVATE HELPERS ===

function UseAsReferenceDialog({
  variant,
  label,
  workspaceId,
  navigate,
  onClose,
}: UseAsReferenceProps & { onClose(): void }) {
  const dialogRef = useModalDialog();
  const mutation = useStudioMutation();
  const [note, setNote] = useState("");
  const [role, setRole] = useState<Reference["role"]>("guide");
  const [added, setAdded] = useState<AddedReference | null>(null);
  const isSaving = mutation.state.status === "saving";

  async function add() {
    const result = await mutation.run((repository) =>
      repository.addVariantReference(variant.id, { role, note }),
    );
    if (result.ok) {
      setAdded(result.value.data);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-label={`Use ${label} as reference`}
      // The screen behind listens for keys on the window (P, X, arrows, Escape); none of them are meant for it now.
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 className={styles.heading}>USE {label} AS REFERENCE</h2>
      <img className={styles.image} src={variant.artwork.imageUrl} alt={label} />
      {added ? (
        <div className={styles.body}>
          <p className={styles.status} role="status">
            {describeOutcome(label, added)}
          </p>
          <div className={styles.actions}>
            <RouteLink
              className={styles.link}
              to={{ name: "references", workspaceId, referenceId: added.reference.id }}
              navigate={navigate}
            >
              OPEN IT IN REFERENCES →
            </RouteLink>
            <Button variant="secondary" onClick={onClose} autoFocus>
              DONE
            </Button>
          </div>
        </div>
      ) : (
        <form
          className={styles.body}
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <Textarea
            label="Your note"
            hint="What about it the agent should carry forward, in your own words."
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
          <p className={styles.hint}>
            {role === "fixed" ? "APPEARS UNALTERED IN EVERY VARIANT" : "STEERS THE LOOK"} · FROM THE NEXT
            ROUND
          </p>
          <div className={styles.actions}>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "ADDING…" : "ADD REFERENCE"}
            </Button>
            <Button type="button" variant="text" onClick={onClose}>
              CANCEL
            </Button>
          </div>
          {mutation.state.status === "failed" ? (
            <p className={styles.fault} role="alert">
              Not added. {mutation.state.error.message}
            </p>
          ) : null}
        </form>
      )}
    </dialog>
  );
}

function describeOutcome(label: string, added: AddedReference): string {
  if (added.isNew) {
    return `${label} is now a reference. The agent is told before it renders the next round.`;
  }
  return added.reference.isRetired
    ? `${label} is already a reference, and it is retired. Restore it in References to use it again.`
    : `${label} is already a reference. Nothing new was stored.`;
}
