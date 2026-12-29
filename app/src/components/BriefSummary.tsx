import type { Brief } from "../domain/studio.types";
import styles from "./BriefSummary.module.css";

// === PUBLIC API ===

/** What the agent was asked for, read-only: the direction, the copy every variant carries and the canvas. */
export function BriefSummary({ brief }: { brief: Brief }) {
  return (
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
  );
}
