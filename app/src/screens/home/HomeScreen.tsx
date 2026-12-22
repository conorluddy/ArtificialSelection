import { Button, Field, GlassPanel } from "@ui";
import { type FormEvent, useEffect, useState } from "react";
import { RouteLink } from "../../routing/RouteLink";
import type { Route } from "../../routing/route.types";
import type { Navigate } from "../../routing/useRoute";
import { defaultSessionClient } from "../../session/defaultSessionClient";
import type { SessionClient, SessionSummary } from "../../session/sessionClient";
import { ScreenFrame } from "../../shell/ScreenFrame";
import type { ScreenProps } from "../screen.types";
import styles from "./HomeScreen.module.css";

const SESSION_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,79}$/;
const SESSION_NAME_ERROR =
  "Use lowercase letters, digits, hyphens and underscores, starting with a letter or digit (80 characters at most).";

// === PUBLIC API ===

/**
 * Canvas screen: Home. Lists the sessions, newest first, and explains how one starts; sessions are made
 * by the agent, not here.
 */
export function HomeScreen({
  navigate,
  client = defaultSessionClient,
}: ScreenProps<"home"> & { client?: SessionClient }) {
  const [sessionName, setSessionName] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const openSession = (event: FormEvent) => {
    event.preventDefault();
    const name = sessionName.trim();
    if (!SESSION_NAME_PATTERN.test(name)) {
      setErrorMessage(SESSION_NAME_ERROR);
      return;
    }
    setErrorMessage(null);
    navigate({ name: "session", workspaceId: name });
  };

  return (
    <ScreenFrame title="Artificial Selection" trail={[]} navigate={navigate}>
      <div className={styles.layout}>
        <GlassPanel className={styles.panel}>
          <div className={styles.header}>
            <h2 className={styles.title}>Review designs</h2>
            <p className={styles.subtitle}>
              Your agent renders rounds. You mark what works and send them back.
            </p>
          </div>
          <RecentSessions client={client} navigate={navigate} />
          <section className={styles.section} aria-labelledby="start-heading">
            <h3 className={styles.label} id="start-heading">
              START A SESSION
            </h3>
            <p className={styles.body}>
              Ask your agent to start a session. It opens one with a brief: a title, the direction you want,
              any copy every design must carry, and the canvas size. Then it renders the first round and this
              page fills in.
            </p>
          </section>
          <form className={styles.section} onSubmit={openSession} noValidate aria-labelledby="open-heading">
            <h3 className={styles.label} id="open-heading">
              OPEN A SESSION
            </h3>
            <Field
              label="Session name"
              placeholder="poster-study"
              value={sessionName}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={errorMessage ? true : undefined}
              aria-describedby={errorMessage ? "session-name-error" : undefined}
              onValueChange={setSessionName}
            />
            {errorMessage ? (
              <p className={styles.error} id="session-name-error" role="alert">
                {errorMessage}
              </p>
            ) : null}
            <div>
              <Button type="submit" glyph="→">
                OPEN
              </Button>
            </div>
          </form>
        </GlassPanel>
      </div>
    </ScreenFrame>
  );
}

// === PRIVATE HELPERS ===

const STATUS_LABELS: Record<NonNullable<SessionSummary["latest_round_status"]>, string> = {
  rendering: "RENDERING",
  ready: "READY TO JUDGE",
  judged: "SENT TO AGENT",
};

/** Nothing while loading or when the server cannot list sessions; the open field below still works. */
function RecentSessions({ client, navigate }: { client: SessionClient; navigate: Navigate }) {
  const [sessions, setSessions] = useState<readonly SessionSummary[]>([]);
  useEffect(() => {
    let isCurrent = true;
    void client.listSessions().then((listed) => {
      if (isCurrent && listed.ok) {
        setSessions(listed.value);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [client]);
  if (sessions.length === 0) {
    return null;
  }
  return (
    <section className={styles.section} aria-labelledby="recent-heading">
      <h3 className={styles.label} id="recent-heading">
        RECENT SESSIONS
      </h3>
      <ul className={styles.sessionList}>
        {sessions.map((summary) => (
          <li key={summary.session}>
            <RouteLink className={styles.sessionLink} to={latestRoundRoute(summary)} navigate={navigate}>
              <span className={styles.sessionTitle}>{summary.title}</span>
              <span className={styles.sessionMeta}>
                {summary.session}
                {summary.latest_round ? ` · R${Number(summary.latest_round)}` : ""}
                {summary.latest_round_status ? ` · ${STATUS_LABELS[summary.latest_round_status]}` : ""}
              </span>
            </RouteLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

function latestRoundRoute(summary: SessionSummary): Route {
  return summary.latest_round
    ? { name: "sheet", workspaceId: summary.session, roundId: summary.latest_round }
    : { name: "session", workspaceId: summary.session };
}
