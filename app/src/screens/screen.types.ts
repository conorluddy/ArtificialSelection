import type { Route } from "../routing/route.types";
import type { Navigate } from "../routing/useRoute";

// === TYPES ===

/** What App hands every screen: its own route (narrowed by name) and a way to go elsewhere. */
export interface ScreenProps<Name extends Route["name"]> {
  route: Extract<Route, { name: Name }>;
  navigate: Navigate;
}
