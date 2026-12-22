import type { ReactNode } from "react";
import { RouteLink } from "../routing/RouteLink";
import type { Navigate } from "../routing/useRoute";
import { useOptionalStudioServices } from "../services/StudioServices";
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
  /** Shows how this round ends (Send to agent, or that it was sent); `roundId` omitted means the latest round. */
  roundAction?: { workspaceId: string; roundId?: string };
  children: ReactNode;
}

/**
 * Every screen renders inside this: the shell with the current theme, its title and its top-bar actions. Inside a
 * session it also links to the session's categories, which no other screen leads to.
 */
export function ScreenFrame({
  title,
  trail = [HOME_CRUMB],
  navigate,
  titleAdornment,
  actions,
  hasCategoriesLink = true,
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
