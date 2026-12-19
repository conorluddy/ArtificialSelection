import { Button } from "@ui";
import { useSyncExternalStore } from "react";
import type { JudgmentSaves } from "../session/judgmentSaves";
import styles from "./AppShell.module.css";

// === PUBLIC API ===

/** Whether the person's marks have reached the session folder. A failure stays until a retry succeeds. */
export function SaveStatus({ saves }: { saves: JudgmentSaves }) {
  const state = useSyncExternalStore(saves.subscribe, saves.current);
  if (state.status === "failed") {
    return (
      <span className={styles.saveFailed} role="alert">
        NOT SAVED · {state.error.message}{" "}
        <Button variant="text" onClick={() => void saves.flush()}>
          Retry
        </Button>
      </span>
    );
  }
  return (
    <span className={styles.saveStatus} role="status">
      {state.status === "saving" ? "SAVING…" : state.status === "saved" ? "SAVED" : ""}
    </span>
  );
}
