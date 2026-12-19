import { createHttpSessionClient, type SessionClient } from "./sessionClient";
import { createStaticSessionClient } from "./staticSessionClient";

// Which server the page talks to is decided when it is built: the local server it ships with, or, for the
// project site (`pnpm build:pages`), none at all.

/** True on the project site, where sessions are bundled files and nothing a visitor does is saved. */
export const IS_STATIC_SITE = import.meta.env.VITE_SESSION_SOURCE === "static";

/** On the project site, the session a visitor lands in. */
export const LANDING_SESSION_ID: string | undefined = import.meta.env.VITE_LANDING_SESSION || undefined;

export const defaultSessionClient: SessionClient = IS_STATIC_SITE
  ? createStaticSessionClient(import.meta.env.BASE_URL)
  : createHttpSessionClient();
