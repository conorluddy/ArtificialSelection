import { Button, Divider } from "@ui";
import type { ReactNode } from "react";
import { RouteLink } from "../routing/RouteLink";
import type { Navigate } from "../routing/useRoute";
import { IS_STATIC_SITE } from "../session/defaultSessionClient";
import type { Theme } from "../theme/useTheme";
import styles from "./AppShell.module.css";

// === PUBLIC API ===

export interface AppShellProps {
  title: string;
  navigate: Navigate;
  theme: Theme;
  onToggleTheme: () => void;
  /** Sits right after the title, e.g. "R1 · HISTORY ▾" or "07 / 20 · 1080 × 1350". */
  titleAdornment?: ReactNode;
  /** Right-hand top-bar actions for the current screen. */
  actions?: ReactNode;
  children: ReactNode;
}

/** The frame every screen sits in: the glass top bar (home, title, actions, theme) and the screen below it. */
export function AppShell({
  title,
  navigate,
  theme,
  onToggleTheme,
  titleAdornment,
  actions,
  children,
}: AppShellProps) {
  return (
    <div className={styles.shell}>
      <header className={styles.topBar}>
        <RouteLink className={styles.homeLink} to={{ name: "home" }} navigate={navigate}>
          ← HOME
        </RouteLink>
        <Divider orientation="vertical" tone="strong" />
        <h1 className={styles.title}>{title}</h1>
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
