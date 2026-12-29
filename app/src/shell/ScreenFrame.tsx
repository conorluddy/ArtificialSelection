import type { ReactNode } from "react";
import type { WorkspaceId } from "../domain/ids";
import { succeed } from "../domain/result";
import { RouteLink } from "../routing/RouteLink";
import type { Navigate } from "../routing/useRoute";
import { useOptionalStudioServices } from "../services/StudioServices";
import { useStudioQuery } from "../services/useStudioQuery";
import { useThemeContext } from "../theme/ThemeContext";
import { AppShell } from "./AppShell";
import styles from "./AppShell.module.css";
import { RoundAction } from "./RoundAction";
import { SaveStatus } from "./SaveStatus";
import { type Crumb, HOME_CRUMB } from "./trail";

// === PUBLIC API ===

export interface ScreenFrameProps {
  /** The current screen, shown as the last step of the breadcrumb. */
  title: string;
  /** The places above this screen. Home alone when left out; pass an empty trail on the home screen itself. */
  trail?: readonly Crumb[];
  navigate: Navigate;
  /** Right after the breadcrumb: round chips, variant counters. */
  titleAdornment?: ReactNode;
  actions?: ReactNode;
  /** False on the categories screen, where it would point at the screen itself. */
  hasCategoriesLink?: boolean;
  /** False on the brief and references screen, for the same reason. */
  hasReferencesLink?: boolean;
  /** Shows how this round ends (Send to agent, or that it was sent); `roundId` omitted means the latest round. */
  roundAction?: { workspaceId: string; roundId?: string };
  children: ReactNode;
}

/**
 * Every screen renders inside this: the shell with the current theme, its title and its top-bar actions. Inside a
 * session it also links to the session's brief and references and to its categories, which no other screen
 * leads to.
 */
export function ScreenFrame({
  title,
  trail = [HOME_CRUMB],
  navigate,
  titleAdornment,
  actions,
  hasCategoriesLink = true,
  hasReferencesLink = true,
  roundAction,
  children,
}: ScreenFrameProps) {
  const { theme, toggleTheme } = useThemeContext();
  const services = useOptionalStudioServices();
  return (
    <AppShell
      title={title}
      trail={trail}
      navigate={navigate}
      theme={theme}
      onToggleTheme={toggleTheme}
      titleAdornment={titleAdornment}
      actions={
        <>
          {services ? <SaveStatus saves={services.repository.saves} /> : null}
          {services && hasReferencesLink ? (
            <ReferencesLink workspaceId={services.repository.sessionId} navigate={navigate} />
          ) : null}
          {services && hasCategoriesLink ? (
            <RouteLink
              className={styles.topBarLink}
              to={{ name: "categories", workspaceId: services.repository.sessionId }}
              navigate={navigate}
            >
              CATEGORIES
            </RouteLink>
          ) : null}
          {actions}
        </>
      }
      dock={roundAction ? <RoundAction {...roundAction} navigate={navigate} /> : null}
    >
      {children}
    </AppShell>
  );
}

// === PRIVATE HELPERS ===

/** To the brief and references, with how many references are in use once that is known. */
function ReferencesLink({ workspaceId, navigate }: { workspaceId: WorkspaceId; navigate: Navigate }) {
  const count = useStudioQuery(
    async (repository) => {
      const workspace = await repository.getWorkspace(workspaceId);
      return workspace.ok
        ? succeed(workspace.value.references.filter((reference) => !reference.isRetired).length)
        : workspace;
    },
    [workspaceId],
  );
  const references = count.status === "ready" ? count.value : null;
  return (
    <RouteLink
      className={styles.topBarLink}
      to={{ name: "references", workspaceId }}
      navigate={navigate}
      aria-label={
        references === null
          ? "Brief and references"
          : `Brief and references, ${references} ${references === 1 ? "reference" : "references"}`
      }
    >
      {references === null ? "BRIEF" : `BRIEF · ${references} ${references === 1 ? "REF" : "REFS"}`}
    </RouteLink>
  );
}
