import type { SessionIssue } from "@session/session.types";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { asId, type WorkspaceId } from "../domain/ids";
import type { StudioError } from "../domain/result";
import { type KeyValueStorage, readLegacyCategoryList } from "../session/categoryStore";
import { defaultSessionClient } from "../session/defaultSessionClient";
import type { SessionClient } from "../session/sessionClient";
import { createSessionRepository, type SessionRepository } from "../session/sessionRepository";
import { createDataRevision, type DataRevision } from "./dataRevision";

// === TYPES ===

/** Everything a session screen needs beyond its route. One instance per open session. */
export interface StudioServices {
  repository: SessionRepository;
  revision: DataRevision;
}

type ServicesState =
  | { status: "opening" }
  | { status: "ready"; services: StudioServices; issues: readonly SessionIssue[] }
  | { status: "failed"; error: StudioError };

// === PUBLIC API ===

/**
 * Opens one session from the studio server, then keeps it current: every change event from the server reloads it
 * and refreshes every query, so rounds fill in while the agent renders.
 */
export function SessionServicesProvider({
  sessionId,
  client = defaultSessionClient,
  storage = browserStorage(),
  failure,
  damaged,
  children,
}: {
  sessionId: string;
  client?: SessionClient;
  /** Read once, for a category list an older page kept in this browser; never written. */
  storage?: KeyValueStorage | null;
  /** Shown when the session cannot be opened. */
  failure: (error: StudioError) => ReactNode;
  /** Shown instead of the session's screens while its folder has issues. */
  damaged: (issues: readonly SessionIssue[]) => ReactNode;
  children: ReactNode;
}) {
  const [state, setState] = useState<ServicesState>({ status: "opening" });

  useEffect(() => {
    const id = asId<WorkspaceId>(sessionId);
    const services = createStudioServices(client, id, storage);
    let isCurrent = true;
    const reload = () =>
      void services.repository.refresh().then((loaded) => {
        if (!isCurrent) {
          return;
        }
        if (loaded.ok) {
          services.revision.bump();
          setState({ status: "ready", services, issues: services.repository.issues() });
        } else {
          setState((current) =>
            current.status === "ready" ? current : { status: "failed", error: loaded.error },
          );
        }
      });
    reload();
    const unsubscribe = client.subscribe(sessionId, reload);
    return () => {
      isCurrent = false;
      unsubscribe();
    };
  }, [client, sessionId, storage]);

  if (state.status === "opening") {
    return null;
  }
  if (state.status === "failed") {
    return <>{failure(state.error)}</>;
  }
  if (state.issues.length > 0) {
    return <>{damaged(state.issues)}</>;
  }
  return <ServicesContext.Provider value={state.services}>{children}</ServicesContext.Provider>;
}

export function useStudioServices(): StudioServices {
  const services = useContext(ServicesContext);
  if (!services) {
    throw new Error("useStudioServices: render inside <SessionServicesProvider>.");
  }
  return services;
}

/** For the shell: the open session's services, or null on screens outside a session. */
export function useOptionalStudioServices(): StudioServices | null {
  return useContext(ServicesContext);
}

/** For tests: provide ready-made services. */
export function StudioServicesTestProvider({
  services,
  children,
}: {
  services: StudioServices;
  children: ReactNode;
}) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

export function createStudioServices(
  client: SessionClient,
  sessionId: WorkspaceId,
  storage: KeyValueStorage | null,
  saveDelayMs?: number,
): StudioServices {
  return {
    repository: createSessionRepository({
      sessionId,
      client,
      legacyCategories: readLegacyCategoryList(sessionId, storage),
      ...(saveDelayMs === undefined ? {} : { saveDelayMs }),
    }),
    revision: createDataRevision(),
  };
}

// === PRIVATE HELPERS ===

const ServicesContext = createContext<StudioServices | null>(null);

function browserStorage(): KeyValueStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
