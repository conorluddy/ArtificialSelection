import { fail, type Result } from "../domain/result";
import { createMemorySessionClient, type MemorySession } from "./memorySessionClient";
import type { SessionClient } from "./sessionClient";

// The session client for a page with no server behind it: the project site. Sessions come from one JSON file
// exported from committed session folders, and images are plain files beside it. Marks, ratings, category edits and sending a
// round all work, held in memory for as long as the tab is open; nothing is written or sent anywhere.

// === PUBLIC API ===

/** Where the exported sessions and their images live, under the page's base address. */
export const STATIC_SESSIONS_DIRECTORY = "demo";

export function createStaticSessionClient(
  baseUrl: string,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): SessionClient {
  const root = `${baseUrl}${STATIC_SESSIONS_DIRECTORY}`;
  let loading: Promise<SessionClient> | undefined;
  const load = () => {
    loading ??= fetchImpl(`${root}/sessions.json`)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`sessions.json answered ${response.status}`);
        }
        return response.json() as Promise<MemorySession[]>;
      })
      .then((sessions) => createMemorySessionClient(sessions, () => new Date().toISOString()));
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
  return {
    listSessions: () => withSessions((client) => client.listSessions()),
    fetchSession: (sessionId) => withSessions((client) => client.fetchSession(sessionId)),
    fetchRound: (sessionId, directory) => withSessions((client) => client.fetchRound(sessionId, directory)),
    putCategories: (sessionId, categories) =>
      withSessions((client) => client.putCategories(sessionId, categories)),
    putJudgments: (sessionId, directory, judgments) =>
      withSessions((client) => client.putJudgments(sessionId, directory, judgments)),
    judgeRound: (sessionId, directory, personNote) =>
      withSessions((client) => client.judgeRound(sessionId, directory, personNote)),
    variantImageUrl: (sessionId, directory, image) => `${root}/${sessionId}/rounds/${directory}/${image}`,
    referenceImageUrl: (sessionId, file) => `${root}/${sessionId}/references/${file}`,
    // Nothing changes the files behind a static page, so there is nothing to listen for.
    subscribe: () => () => undefined,
  };
}
