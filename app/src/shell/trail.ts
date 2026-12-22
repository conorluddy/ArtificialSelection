import type { Route } from "../routing/route.types";

// The top bar's breadcrumb: the places above the current screen, outermost first. Every screen says where it
// sits with one of these, so the way back always reads the same: Home → session → round → here.

// === TYPES ===

export interface Crumb {
  label: string;
  to: Route;
  /** A name of any length, such as a session's: the one step that gives way when the bar is short of room. */
  canShorten?: boolean;
}

// === PUBLIC API ===

export const HOME_CRUMB: Crumb = { label: "Home", to: { name: "home" } };

/** Home → the session. `sessionName` is the brief's title once it is loaded; the folder name until then. */
export function sessionTrail(workspaceId: string, sessionName: string = workspaceId): readonly Crumb[] {
  return [HOME_CRUMB, { label: sessionName, to: { name: "session", workspaceId }, canShorten: true }];
}

/** Home → the session → one of its rounds. A round's folder name is its number, so "02" reads as Round 2. */
export function roundTrail(workspaceId: string, roundId: string, sessionName?: string): readonly Crumb[] {
  return [
    ...sessionTrail(workspaceId, sessionName),
    { label: `Round ${Number(roundId)}`, to: { name: "sheet", workspaceId, roundId } },
  ];
}
