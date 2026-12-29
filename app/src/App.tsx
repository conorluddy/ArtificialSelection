import { StatusMessage } from "@ui";
import { useEffect } from "react";
import { fromAddress } from "./routing/basePath";
import type { Route } from "./routing/route.types";
import { type Navigate, useRoute } from "./routing/useRoute";
import { CategorySettingsScreen } from "./screens/categories/CategorySettingsScreen";
import { ContactSheetScreen } from "./screens/contactSheet/ContactSheetScreen";
import { ExportScreen } from "./screens/export/ExportScreen";
import { RoundHistoryScreen } from "./screens/history/RoundHistoryScreen";
import { HomeScreen } from "./screens/home/HomeScreen";
import { InspectScreen } from "./screens/inspect/InspectScreen";
import { MarkedDetailsScreen } from "./screens/markedDetails/MarkedDetailsScreen";
import { ReferencesScreen } from "./screens/references/ReferencesScreen";
import { SendToAgentScreen } from "./screens/send/SendToAgentScreen";
import { SessionScreen } from "./screens/session/SessionScreen";
import { SessionServicesProvider } from "./services/StudioServices";
import { LANDING_SESSION_ID } from "./session/defaultSessionClient";
import { ScreenFrame } from "./shell/ScreenFrame";
import { SessionFaultView } from "./shell/SessionFaultView";
import { ThemeProvider } from "./theme/ThemeContext";

// === PUBLIC API ===

/** The studio: theme, the open session (from the address), then the screen the address names. */
export function App() {
  const { route, navigate } = useRoute();
  useSessionParameter(navigate);
  const sessionId = "workspaceId" in route ? route.workspaceId : null;
  return (
    <ThemeProvider>
      {sessionId ? (
        <SessionServicesProvider
          key={sessionId}
          sessionId={sessionId}
          failure={(error) => (
            <ScreenFrame title={sessionId} navigate={navigate}>
              <StatusMessage
                code={error.code === "not-found" ? "E-404 · NO SESSION" : "E · SERVER"}
                role="alert"
              >
                {error.code === "not-found"
                  ? `${error.message} Ask your agent to start a session.`
                  : error.message}
              </StatusMessage>
            </ScreenFrame>
          )}
          damaged={(issues) => <SessionFaultView sessionId={sessionId} issues={issues} navigate={navigate} />}
        >
          <CurrentScreen route={route} navigate={navigate} />
        </SessionServicesProvider>
      ) : (
        <CurrentScreen route={route} navigate={navigate} />
      )}
    </ThemeProvider>
  );
}

// === PRIVATE HELPERS ===

/** The demo session that `pnpm dev` serves from the contract fixture. */
const DEMO_SESSION_ID = "demo";

/**
 * `/?session=s` opens session s; `?demo` opens the dev fixture. Both move to the session's page. On the project
 * site a visitor who arrives at the front door is taken straight into its session; home stays reachable from there.
 */
function useSessionParameter(navigate: Navigate) {
  useEffect(() => {
    const parameters = new URLSearchParams(window.location.search);
    const isFrontDoor = fromAddress(window.location.pathname) === "/";
    const sessionId =
      parameters.get("session") ??
      (parameters.has("demo") ? DEMO_SESSION_ID : null) ??
      (isFrontDoor ? (LANDING_SESSION_ID ?? null) : null);
    if (sessionId) {
      navigate({ name: "session", workspaceId: sessionId }, { replace: true });
    }
  }, [navigate]);
}

function CurrentScreen({ route, navigate }: { route: Route; navigate: Navigate }) {
  switch (route.name) {
    case "home":
      return <HomeScreen route={route} navigate={navigate} />;
    case "session":
      return <SessionScreen route={route} navigate={navigate} />;
    case "sheet":
      return <ContactSheetScreen route={route} navigate={navigate} />;
    case "inspect":
      return <InspectScreen route={route} navigate={navigate} />;
    case "categories":
      return <CategorySettingsScreen route={route} navigate={navigate} />;
    case "references":
      return <ReferencesScreen route={route} navigate={navigate} />;
    case "marked":
      return <MarkedDetailsScreen route={route} navigate={navigate} />;
    case "history":
      return <RoundHistoryScreen route={route} navigate={navigate} />;
    case "send":
      return <SendToAgentScreen route={route} navigate={navigate} />;
    case "export":
      return <ExportScreen route={route} navigate={navigate} />;
    case "notFound":
      return (
        <ScreenFrame title="Not found" navigate={navigate}>
          <StatusMessage code="E-404 · NOT FOUND" role="alert">
            {`Nothing at ${route.path}.`}
          </StatusMessage>
        </ScreenFrame>
      );
  }
}
