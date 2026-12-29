import { join } from "node:path";
import type { CallToolResult, McpServer, ServerContext } from "@modelcontextprotocol/server";
import * as z from "zod";
import { sessionUrl } from "../server/httpServer.js";
import { SESSION_PATHS } from "../session/contract.js";
import { ensureRegionCrops, type RegionCrops } from "../session/crops.js";
import {
  activeCategories,
  describeSession,
  listSessions,
  readCategories,
} from "../session/describeSession.js";
import { type Feedback, type JudgedFeedback, waitForFeedback } from "../session/feedback.js";
import {
  briefInputSchema,
  referenceRoleSchema,
  sessionIdSchema,
  variantInputSchema,
} from "../session/records.js";
import { referencesInUse } from "../session/referenceReport.js";
import { addReference } from "../session/references.js";
import type { Result, StudioError } from "../session/result.js";
import {
  ensureSession,
  type OpenedSession,
  readyRound,
  reopenSession,
  roundDirectoryFor,
  type StudioContext,
  sessionDirectoryFor,
  startNextRound,
} from "../session/sessionOperations.js";
import { addVariant, readVariantRecords } from "../session/variants.js";
import {
  feedbackGuidance,
  handoverGuidance,
  keptReferenceGuidance,
  pendingGuidance,
  roundGuidance,
  TOOL_DESCRIPTIONS,
} from "./guidance.js";
import { toolFailure, toolResultFrom, toolSuccess } from "./toolResult.js";

// The MCP tools: a thin adapter over src/session. Each tool checks nothing itself beyond its input shape; the
// session operations decide, and their errors are returned as `{ code, message, retryable }`.

// === TYPES ===

export interface ToolDependencies {
  /** Where sessions live, or why that is unusable; every tool reports the reason. */
  context: Result<StudioContext>;
  /** The review page's origin, e.g. http://127.0.0.1:5274. */
  reviewOrigin: string;
}

export const DEFAULT_WAIT_SECONDS = 25;
export const MAX_WAIT_SECONDS = 50;
const PROGRESS_INTERVAL_SECONDS = 10;

const session = sessionIdSchema.describe(
  "The session's name: lowercase letters, digits, - and _, e.g. launch-poster.",
);

// === PUBLIC API ===

export function registerTools(server: McpServer, dependencies: ToolDependencies): void {
  const { reviewOrigin } = dependencies;
  /** Runs a tool against the sessions root, or reports why there is none. Nothing a tool throws reaches the host raw. */
  const withContext = async (
    run: (context: StudioContext) => CallToolResult | Promise<CallToolResult>,
  ): Promise<CallToolResult> => {
    if (!dependencies.context.ok) {
      return toolFailure(dependencies.context.error);
    }
    try {
      return await run(dependencies.context.value);
    } catch (error) {
      return toolFailure(unexpectedError(error));
    }
  };

  server.registerTool(
    "open_session",
    {
      title: "Open a design session",
      description: TOOL_DESCRIPTIONS.open_session,
      inputSchema: z.strictObject({
        session,
        brief: briefInputSchema.optional().describe("Required to create a session; leave out to reopen one."),
      }),
    },
    ({ session, brief }) =>
      withContext((context) =>
        toolResultFrom(
          brief ? ensureSession(context, session, brief) : reopenSession(context, session),
          (opened) => describeOpenedSession(opened, reviewOrigin),
        ),
      ),
  );

  server.registerTool(
    "add_reference",
    {
      title: "Add a reference file",
      description: TOOL_DESCRIPTIONS.add_reference,
      inputSchema: z.strictObject({
        session,
        file: z.string().min(1).describe("Absolute path of the file the person gave."),
        role: referenceRoleSchema
          .optional()
          .describe(
            "fixed: appears unaltered in every variant. guide: steers the look. Defaults to guide for a new reference; left out for one already added, its role is kept.",
          ),
        note: z.string().optional().describe("The person's own words about this reference, verbatim."),
      }),
    },
    ({ session, file, role, note }) =>
      withContext((context) =>
        toolResultFrom(addReference(context, session, { file, role, note }), (added) => ({
          data: {
            ...added,
            path: join(
              sessionDirectoryFor(context.rootDirectory, session),
              SESSION_PATHS.references,
              added.reference.file,
            ),
          },
          ...(added.kept.length > 0 ? { guidance: keptReferenceGuidance(added.kept) } : {}),
        })),
      ),
  );

  server.registerTool(
    "start_round",
    {
      title: "Start the next round",
      description: TOOL_DESCRIPTIONS.start_round,
      inputSchema: z.strictObject({ session }),
    },
    ({ session }) =>
      withContext((context) =>
        toolResultFrom(startNextRound(context, session), (started) => ({
          data: {
            ...started,
            categories: activeCategories(readCategories(sessionDirectoryFor(context.rootDirectory, session))),
          },
          guidance: roundGuidance(started.round, started.max_variants, started.previous_direction, {
            hasChanges:
              started.round > 1 &&
              (started.references_retired.length > 0 ||
                started.references.some((reference) => reference.state !== "unchanged")),
          }),
        })),
      ),
  );

  server.registerTool(
    "add_variant",
    {
      title: "Add a rendered variant",
      description: TOOL_DESCRIPTIONS.add_variant,
      inputSchema: variantInputSchema.extend({ session }),
    },
    ({ session, ...variant }) =>
      withContext((context) =>
        toolResultFrom(addVariant(context, session, variant), (added) => ({ data: added })),
      ),
  );

  server.registerTool(
    "ready_round",
    {
      title: "Mark the round ready for the person",
      description: TOOL_DESCRIPTIONS.ready_round,
      inputSchema: z.strictObject({
        session,
        summary: z
          .string()
          .min(1)
          .describe(
            "What changed since the last round, why, and why this many variants. Short paragraphs, a line break between them.",
          ),
      }),
    },
    ({ session, summary }) =>
      withContext((context) =>
        toolResultFrom(readyRound(context, session, summary), (ready) => {
          const url = sessionUrl(reviewOrigin, session);
          return { data: { ...ready, url }, guidance: handoverGuidance(ready.round, url) };
        }),
      ),
  );

  server.registerTool(
    "get_feedback",
    {
      title: "Read the person's judgments",
      description: TOOL_DESCRIPTIONS.get_feedback,
      inputSchema: z.strictObject({
        session,
        wait_seconds: z
          .number()
          .min(0)
          .max(MAX_WAIT_SECONDS)
          .default(DEFAULT_WAIT_SECONDS)
          .describe(
            `How long to wait for the person to send the round: 0 to ${MAX_WAIT_SECONDS}, default ${DEFAULT_WAIT_SECONDS}.`,
          ),
      }),
      // Not read-only: it writes the crops. It only ever adds those derived files, and repeating it changes nothing more.
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    ({ session, wait_seconds }, requestContext) =>
      withContext(async (context) => {
        const feedback = await waitForFeedback(context, session, {
          waitSeconds: wait_seconds,
          signal: requestContext.mcpReq.signal,
          onWaiting: (waitedSeconds) => reportWaiting(requestContext, waitedSeconds, wait_seconds),
        });
        if (!feedback.ok) {
          return toolFailure(feedback.error);
        }
        const described = await describeFeedback(context, feedback.value, sessionUrl(reviewOrigin, session));
        return toolSuccess(described.data, described.guidance);
      }),
  );

  server.registerTool(
    "list_sessions",
    {
      title: "List design sessions",
      description: TOOL_DESCRIPTIONS.list_sessions,
      inputSchema: z.strictObject({}),
      annotations: { readOnlyHint: true },
    },
    () =>
      withContext((context) => {
        const sessions = listSessions(context.rootDirectory).map((summary) => ({
          ...summary,
          url: sessionUrl(reviewOrigin, summary.session),
        }));
        return toolSuccess({ root: context.rootDirectory, sessions });
      }),
  );
}

// === PRIVATE HELPERS ===

/** A failure nobody planned for, usually the filesystem refusing something, in the same shape as every other error. */
function unexpectedError(error: unknown): StudioError {
  const reason = error instanceof Error ? error.message : String(error);
  return {
    code: "STUDIO_UNEXPECTED",
    message: `The tool failed unexpectedly: ${reason}. Check that the sessions root and the session folder are readable and writable, then try again.`,
    retryable: true,
  };
}

/** Where a session stands, so a reopened one can be continued from the files alone. */
function describeOpenedSession(
  opened: OpenedSession,
  reviewOrigin: string,
): { data: unknown; guidance: string } {
  const description = describeSession(opened.path);
  const latest = description.rounds.at(-1);
  const references = referencesInUse(opened.path);
  const data = {
    session: opened.session,
    created: opened.created,
    path: opened.path,
    url: sessionUrl(reviewOrigin, opened.session),
    brief: opened.brief,
    references,
    categories: activeCategories(description.categories),
    rounds: description.rounds.length,
    latest_round: latest
      ? { number: latest.number, status: latest.status, variant_count: latest.variant_count }
      : null,
    issues: description.issues,
  };
  return { data, guidance: nextStep(latest, description.issues.length) };
}

function nextStep(latest: { number: number; status: string } | undefined, issueCount: number): string {
  if (issueCount > 0) {
    return "This session folder has problems, listed in issues with a suggested fix for each. Fix them before going on; the tools refuse to write to an invalid session.";
  }
  if (!latest) {
    return "Next: add_reference for every image file the person has shown you so far in this conversation, with their own words about it as the note. If something they showed is not a file you can add, tell them, and say they can drop or paste it on the review page (Brief and references). Read the references, then start_round.";
  }
  if (latest.status === "rendering") {
    return `Round ${latest.number} is still rendering. Next: add its remaining variants with add_variant, then ready_round.`;
  }
  if (latest.status === "ready") {
    return `Round ${latest.number} is waiting for the person. Next: give them the url, then get_feedback.`;
  }
  return `Round ${latest.number} has been judged. Next: get_feedback to read the judgments, then start_round.`;
}

async function describeFeedback(
  context: StudioContext,
  feedback: Feedback,
  reviewUrl: string,
): Promise<{ data: unknown; guidance: string }> {
  if (feedback.status === "pending") {
    return { data: { ...feedback, url: reviewUrl }, guidance: pendingGuidance(feedback.round, reviewUrl) };
  }
  const roundDirectory = roundDirectoryFor(
    sessionDirectoryFor(context.rootDirectory, feedback.session),
    feedback.round,
  );
  const variants = readVariantRecords(join(roundDirectory, SESSION_PATHS.variants));
  const marked = new Set(feedback.judgments.regions.map((region) => region.variant_id));
  const flagged = new Set(feedback.flags.map((flag) => flag.variant_id));
  // Neither marked nor flagged: the person said nothing about it, which is not a rejection.
  const unjudged = variants.map((variant) => variant.id).filter((id) => !marked.has(id) && !flagged.has(id));
  const { crops, missing } = await cropsFor(roundDirectory, feedback, variants);
  return {
    data: { ...feedback, unjudged_variants: unjudged, crops, crops_missing: missing },
    guidance: feedbackGuidance({
      direction: feedback.next_direction,
      hasNothingToCorrect: feedback.person_note === null && feedback.judgments.judgments.length === 0,
      hasReferenceChanges: feedback.references_changed.length > 0,
    }),
  };
}

/** The round's crops. Whatever goes wrong making them, the judgments are still returned, with the reason. */
async function cropsFor(
  roundDirectory: string,
  feedback: JudgedFeedback,
  variants: Parameters<typeof ensureRegionCrops>[2],
): Promise<RegionCrops> {
  try {
    return await ensureRegionCrops(roundDirectory, feedback.judgments, variants);
  } catch (error) {
    const reason = `Crops could not be made: ${error instanceof Error ? error.message : String(error)}. Open each variant image at the region's rect instead.`;
    return {
      crops: [],
      missing: feedback.judgments.regions.map((region) => ({
        region_id: region.id,
        variant_id: region.variant_id,
        reason,
      })),
    };
  }
}

/** Tells a client that asked for progress that the wait is still alive; some hosts reset their timeout on it. */
function reportWaiting(requestContext: ServerContext, waitedSeconds: number, waitSeconds: number): void {
  const progressToken = requestContext.mcpReq._meta?.progressToken;
  if (progressToken === undefined || waitedSeconds % PROGRESS_INTERVAL_SECONDS !== 0) {
    return;
  }
  const params = {
    progressToken,
    progress: waitedSeconds,
    total: waitSeconds,
    message: "Waiting for the person to send the round.",
  };
  requestContext.mcpReq.notify({ method: "notifications/progress", params }).catch(() => undefined);
}
