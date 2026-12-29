// === TYPES ===

/**
 * Every place in the studio has an address, so any round or variant can be restored from a URL.
 * `workspaceId` is the session folder name, `roundId` the round folder ("01"). The domain model brands them.
 */
export type Route =
  | { name: "home" }
  | { name: "sheet"; workspaceId: string; roundId: string }
  | { name: "inspect"; workspaceId: string; roundId: string; variantId: string }
  | { name: "session"; workspaceId: string }
  | { name: "send"; workspaceId: string; roundId: string }
  | { name: "export"; workspaceId: string; roundId: string; variantId: string }
  | { name: "history"; workspaceId: string }
  | { name: "marked"; workspaceId: string }
  | { name: "categories"; workspaceId: string }
  /** The brief and the references. `referenceId` brings that reference into view. */
  | { name: "references"; workspaceId: string; referenceId?: string }
  | { name: "notFound"; path: string };

export type RouteName = Route["name"];
