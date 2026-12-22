import { Button } from "@ui";
import { Fragment, type ReactNode } from "react";
import { RouteLink } from "../routing/RouteLink";
import type { Navigate } from "../routing/useRoute";
import { IS_STATIC_SITE } from "../session/defaultSessionClient";
import type { Theme } from "../theme/useTheme";
import styles from "./AppShell.module.css";
import type { Crumb } from "./trail";

// === PUBLIC API ===

export interface AppShellProps {
  /** The current screen: the last step of the breadcrumb. */
  title: string;
  /** The places above it, outermost first; empty on the home screen. */
  trail: readonly Crumb[];
  navigate: Navigate;
  theme: Theme;
  onToggleTheme: () => void;
  /** Sits right after the breadcrumb, e.g. "R1 · HISTORY ▾" or "07 / 20 · 1080 × 1350". */
  titleAdornment?: ReactNode;
  /** Right-hand top-bar actions for the current screen. */
  actions?: ReactNode;
  /** How the screen's task ends (send the round), docked in the bottom-right corner. */
  dock?: ReactNode;
  children: ReactNode;
}

/** The frame every screen sits in: the glass top bar (breadcrumb, actions, theme) and the screen below it. */
export function AppShell({
  title,
  trail,
  navigate,
  theme,
  onToggleTheme,
  titleAdornment,
  actions,
  dock,
  children,
}: AppShellProps) {
  return (
    <div className={styles.shell}>
      <header className={styles.topBar}>
        <nav className={styles.trail} aria-label="Breadcrumb">
          {trail.map((crumb) => (
            <Fragment key={crumb.label}>
              <RouteLink
                className={crumb.canShorten ? styles.crumbName : styles.crumb}
                to={crumb.to}
                navigate={navigate}
                title={crumb.canShorten ? crumb.label : undefined}
              >
                {crumb.label}
              </RouteLink>
              <span className={styles.crumbSeparator} aria-hidden="true">
                →
              </span>
            </Fragment>
          ))}
          <h1 className={styles.title} aria-current="page">
            {title}
          </h1>
        </nav>
        {titleAdornment}
        <span className={styles.spacer} />
        {actions}
        <Button
          variant="text"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
        >
          {theme === "dark" ? "LIGHT" : "DARK"}
        </Button>
      </header>
      {IS_STATIC_SITE ? <SiteNotice /> : null}
      <main className={styles.main}>{children}</main>
      <div className={styles.dock}>{dock}</div>
    </div>
  );
}

// === PRIVATE HELPERS ===

/** On the project site only: what the visitor is looking at, and that nothing they do here leaves the tab. */
function SiteNotice() {
  return (
    <p className={styles.siteNotice}>
      <span className={styles.siteNoticeLabel}>LIVE DEMO</span>
      This is the review page of Artificial Selection, showing a real round an agent rendered through it.
      Mark, rate and send as you would: nothing leaves this tab.{" "}
      <a href="https://github.com/conorluddy/artificialselection#readme">Install it →</a>
    </p>
  );
}
