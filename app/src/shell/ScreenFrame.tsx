import type { ReactNode } from "react";
import { RouteLink } from "../routing/RouteLink";
import type { Navigate } from "../routing/useRoute";
import { useOptionalStudioServices } from "../services/StudioServices";
import { useThemeContext } from "../theme/ThemeContext";
import { AppShell } from "./AppShell";
import styles from "./AppShell.module.css";
import { SaveStatus } from "./SaveStatus";

// === PUBLIC API ===

export interface ScreenFrameProps {
  title: string;
  navigate: Navigate;
  /** Right after the title: round chips, variant counters. */
  titleAdornment?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}

/**
 * Every screen renders inside this: the shell with the current theme, its title and its top-bar actions. Inside a
 * session it also links to the session's categories, which no other screen leads to.
 */
export function ScreenFrame({ title, navigate, titleAdornment, actions, children }: ScreenFrameProps) {
  const { theme, toggleTheme } = useThemeContext();
  const services = useOptionalStudioServices();
  return (
    <AppShell
      title={title}
      navigate={navigate}
      theme={theme}
      onToggleTheme={toggleTheme}
      titleAdornment={titleAdornment}
      actions={
        <>
          {services ? <SaveStatus saves={services.repository.saves} /> : null}
          {services ? (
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
    >
      {children}
    </AppShell>
  );
}
