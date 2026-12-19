import type { SessionIssue } from "@session/session.types";
import { StatusMessage } from "@ui";
import type { Navigate } from "../routing/useRoute";
import { ScreenFrame } from "./ScreenFrame";
import styles from "./SessionFaultView.module.css";

// === PUBLIC API ===

/**
 * Shown in place of every screen when the session folder is damaged, so a bad file is named and fixable instead of
 * leaving a blank page. The agent can repair the files; the page picks the fix up by itself.
 */
export function SessionFaultView({
  sessionId,
  issues,
  navigate,
}: {
  sessionId: string;
  issues: readonly SessionIssue[];
  navigate: Navigate;
}) {
  return (
    <ScreenFrame title={sessionId} navigate={navigate}>
      <section className={styles.fault} aria-labelledby="session-problems-heading">
        <h2 className={styles.heading} id="session-problems-heading">
          This session folder has problems
        </h2>
        <p className={styles.intro}>
          Artificial Selection cannot show the session until these are fixed. Ask your agent to repair them;
          this page updates when the files change.
        </p>
        <ul className={styles.issues}>
          {issues.map((issue) => (
            <li key={`${issue.code}:${issue.file}:${issue.path}:${issue.message}`}>
              <StatusMessage code={issue.code} markShape="diamond-outline" role="alert">
                <span className={styles.location}>
                  {issue.file}
                  {issue.path ? ` at ${issue.path}` : ""}
                </span>
                <span className={styles.message}>{issue.message}</span>
                {issue.suggestion ? <span className={styles.suggestion}>{issue.suggestion}</span> : null}
              </StatusMessage>
            </li>
          ))}
        </ul>
      </section>
    </ScreenFrame>
  );
}
