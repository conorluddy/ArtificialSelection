import { fail, type Result } from "../domain/result";
import {
  createMemorySessionClient,
  type MemorySession,
  type MemorySessionClient,
} from "./memorySessionClient";
import type { SessionClient } from "./sessionClient";

// The session client for a page with no server behind it: the project site. Sessions come from one JSON file
// exported from committed session folders, and images are plain files beside it. Marks, ratings, category edits,
// images attached to notes, references and sending a round all work, held in memory for as long as the tab is open; nothing
// is written or sent anywhere.

// === PUBLIC API ===

/** Where the exported sessions and their images live, under the page's base address. */
export const STATIC_SESSIONS_DIRECTORY = "demo";

export function createStaticSessionClient(
  baseUrl: string,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): SessionClient {
  const root = `${baseUrl}${STATIC_SESSIONS_DIRECTORY}`;
  let loading: Promise<MemorySessionClient> | undefined;
  /** Set once the sessions are loaded; image addresses are asked for synchronously. */
  let loaded: MemorySessionClient | undefined;
  const load = () => {
    loading ??= fetchImpl(`${root}/sessions.json`)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`sessions.json answered ${response.status}`);
        }
        return response.json() as Promise<MemorySession[]>;
      })
      .then((sessions) => {
        loaded = createMemorySessionClient(sessions, () => new Date().toISOString());
        return loaded;
      });
    return loading;
  };
  const withSessions = async <T>(run: (client: SessionClient) => Promise<Result<T>>): Promise<Result<T>> => {
    try {
      return await run(await load());
    } catch (error) {
      // Let a reload try again instead of remembering the failure.
      loading = undefined;
      const reason = error instanceof Error ? error.message : String(error);
      return fail(
        "server-unavailable",
        `The demo session could not be loaded (${reason}). Reload the page.`,
        true,
      );
    }
  };
  const variantImageUrl = (sessionId: string, directory: string, image: string) =>
    `${root}/${sessionId}/rounds/${directory}/${image}`;
  return {
    listSessions: () => withSessions((client) => client.listSessions()),
    fetchSession: (sessionId) => withSessions((client) => client.fetchSession(sessionId)),
    fetchRound: (sessionId, directory) => withSessions((client) => client.fetchRound(sessionId, directory)),
    putCategories: (sessionId, categories) =>
      withSessions((client) => client.putCategories(sessionId, categories)),
    putJudgments: (sessionId, directory, judgments) =>
      withSessions((client) => client.putJudgments(sessionId, directory, judgments)),
    judgeRound: (sessionId, directory, sent) =>
      withSessions((client) => client.judgeRound(sessionId, directory, sent)),
    putAttachment: (sessionId, directory, image) =>
      withSessions((client) => client.putAttachment(sessionId, directory, image)),
    variantImageUrl,
    postReference: (sessionId, image, fileName) =>
      withSessions((client) => client.postReference(sessionId, image, fileName)),
    postVariantReference: (sessionId, round, variantFileId) =>
      withSessions((client) => client.postVariantReference(sessionId, round, variantFileId)),
    putReference: (sessionId, referenceId, edit) =>
      withSessions((client) => client.putReference(sessionId, referenceId, edit)),
    // A reference added in this tab exists only here; one in an exported session is a file beside the others.
    referenceImageUrl(sessionId, file) {
      const variant = loaded?.variantOfReference(sessionId, file);
      return (
        loaded?.uploadedReferenceUrl(sessionId, file) ??
        (variant ? variantImageUrl(sessionId, variant.directory, variant.image) : undefined) ??
        `${root}/${sessionId}/references/${file}`
      );
    },
    // An image attached in this tab exists only here; one in an exported session is a file beside the others.
    attachmentImageUrl: (sessionId, directory, file) =>
      loaded?.uploadedImageUrl(sessionId, directory, file) ??
      `${root}/${sessionId}/rounds/${directory}/attachments/${file}`,
    // Nothing changes the files behind a static page, so there is nothing to listen for.
    subscribe: () => () => undefined,
  };
}
