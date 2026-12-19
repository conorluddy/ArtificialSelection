import type { Reference } from "../domain/studio.types";
import styles from "./References.module.css";

// === PUBLIC API ===

/** The brief's references, grouped: fixed ones appear unaltered in every variant, guides steer the look. */
export function ReferenceGroups({ references }: { references: readonly Reference[] }) {
  if (references.length === 0) {
    return null;
  }
  const groups = [
    { role: "fixed", title: "FIXED · APPEARS UNALTERED" },
    { role: "guide", title: "GUIDES · STEER THE LOOK" },
  ] as const;
  return (
    <div className={styles.groups}>
      {groups.map(({ role, title }) => {
        const inGroup = references.filter((reference) => reference.role === role);
        return inGroup.length === 0 ? null : (
          <section key={role} aria-label={`${role} references`}>
            <h3 className={styles.groupTitle}>{title}</h3>
            <ul className={styles.list}>
              {inGroup.map((reference) => (
                <li key={reference.id} className={styles.item}>
                  <img className={styles.image} src={reference.imageUrl} alt={describeReference(reference)} />
                  {reference.note ? (
                    <p className={styles.note}>
                      <span className={styles.noteLabel}>YOUR NOTE</span> {reference.note}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** A small row of thumbnails for the sheet heading. */
export function ReferenceStrip({ references }: { references: readonly Reference[] }) {
  if (references.length === 0) {
    return null;
  }
  return (
    <ul className={styles.strip} aria-label="References">
      {references.map((reference) => (
        <li key={reference.id}>
          <img
            className={styles.thumbnail}
            src={reference.imageUrl}
            alt={describeReference(reference)}
            title={reference.note ?? undefined}
          />
        </li>
      ))}
    </ul>
  );
}

// === PRIVATE HELPERS ===

function describeReference(reference: Reference): string {
  const role = reference.role === "fixed" ? "Fixed reference" : "Guide reference";
  return `${role}: ${reference.id}${reference.note ? `. Your note: ${reference.note}` : ""}`;
}
