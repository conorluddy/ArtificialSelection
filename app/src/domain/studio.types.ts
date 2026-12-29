import type { RoundDirection, VariantFlag } from "@session/contract";
import type { Rating } from "@ui";
import type { CategoryId, JudgmentId, RegionId, RoundId, VariantId, WorkspaceId } from "./ids";

// The studio's data model, mapped from the session folder contract (src/session) in one place:
// src/session/sessionMapping.ts.
// Timestamps are ISO 8601 strings.

// === WORKSPACE AND BRIEF ===

/** A studio session: the agent renders its rounds; the app shows them and records judgments. */
export interface Workspace {
  /** The session folder name, e.g. "poster-study". */
  id: WorkspaceId;
  name: string;
  brief: Brief;
  references: readonly Reference[];
  /** Ordered; the first four are offered in the region popover. Kept in the session folder. */
  categoryOrder: readonly CategoryId[];
  createdAt: string;
}

/** What the agent is told to aim at: given with the brief, or added on the page at any time. */
export interface Reference {
  id: string;
  imageUrl: string;
  /** fixed: appears unaltered in every variant. guide: steers the look only. */
  role: "fixed" | "guide";
  /** The person's own words. Agent observations are never merged in. */
  note: string | null;
  provenance: ReferenceArrival;
  /** Kept and shown, but the agent no longer follows it. Only the person retires or restores one. */
  isRetired: boolean;
  /** Its name inside references/, shown when there is no preview. */
  fileName: string;
  /** False for a font, a palette file or anything else the browser cannot show as an image. */
  isImage: boolean;
  addedAt: string;
}

/** How a reference arrived: a file the agent was given, an image added on the page, or a variant's image. */
export type ReferenceArrival =
  | { kind: "file"; sourcePath: string }
  | { kind: "page"; fileName: string | null }
  | { kind: "variant"; session: string; round: number; variantFileId: string };

export interface Brief {
  direction: string;
  /** Rendered exactly, in order. */
  requiredCopy: readonly string[];
  canvas: CanvasSize;
  /** Upper limit on variants per round; the agent picks how many. */
  maxVariants: number;
}

export interface CanvasSize {
  widthPx: number;
  heightPx: number;
}

// === CATEGORIES ===

export interface Category {
  id: CategoryId;
  workspaceId: WorkspaceId;
  name: string;
  /** "What to look for". Judgments carry a snapshot, so past rounds keep the wording they were judged with. */
  guidance: string;
  isArchived: boolean;
}

// === ROUNDS AND VARIANTS ===

/** rendering: the agent is still adding variants. ready: the person can judge. judged: sent to the agent, locked. */
export type RoundStatus = "rendering" | "ready" | "judged";

export interface Round {
  /** The round folder, e.g. "01". */
  id: RoundId;
  workspaceId: WorkspaceId;
  /** 1 shows as R1. */
  number: number;
  name: string | null;
  status: RoundStatus;
  parent: RoundParent;
  inputs: RoundInputs;
  /** What the agent changed and why; null while it is still rendering. */
  summary: string | null;
  /** The person's note sent with the round, once judged. */
  personNote: string | null;
  /** How widely the person asked the next round to explore when they sent this one; null when they chose nothing. */
  nextDirection: RoundDirection | null;
  createdAt: string;
}

/** root: a first round. round: the agent made it after that round was judged. */
export type RoundParent = { kind: "root" } | { kind: "round"; roundId: RoundId } | { kind: "unknown" };

/** What the round was made from, as recorded on disk. */
export interface RoundInputs {
  brief: Brief;
  direction: string;
  /** The round's variant limit, copied from the brief when it started. */
  requestedCount: number;
  /** Earlier judgments the round's variants respond to. */
  selectedJudgments: readonly JudgmentSnapshot[];
}

export interface JudgmentSnapshot {
  judgmentId: JudgmentId;
  source: { roundId: RoundId; variantId: VariantId; regionId: RegionId; rect: RegionRect };
  rating: Rating;
  note: string | null;
  category: { id: CategoryId; name: string; guidance: string } | null;
}

export interface Variant {
  /** Unique in the session: the round folder and the variant file stem, e.g. "01-v03". */
  id: VariantId;
  roundId: RoundId;
  /** 1-based position on the sheet: 7 shows as V-07. */
  number: number;
  artwork: Artwork;
  /** The agent's free-text label for whatever rendered it, e.g. "svg". */
  tool: string;
}

/** The person's verdict on a whole variant; no flag is null. */
export type { VariantFlag };

/** An image the agent rendered, served by the studio server. */
export interface Artwork {
  imageUrl: string;
}

// === REGIONS AND JUDGMENTS ===

export interface Region {
  id: RegionId;
  variantId: VariantId;
  roundId: RoundId;
  workspaceId: WorkspaceId;
  /** Sequential label per workspace: 1 shows as M-01. */
  number: number;
  /** In artwork pixels, so it stays on the same detail through zoom and resize. */
  rect: RegionRect;
  /** Set when the person clicked a detectable element rather than drawing. */
  elementLabel: string | null;
  createdAt: string;
}

export interface RegionRect {
  xPx: number;
  yPx: number;
  widthPx: number;
  heightPx: number;
}

/** An image the person attached to a note: their reference for that region under that category. */
export interface Attachment {
  /** Its name in the round's attachments folder; the same image always has the same name. */
  file: string;
  imageUrl: string;
  widthPx: number;
  heightPx: number;
}

/** One opinion about one region: a rating, a note, images or any of them, with an optional category. */
export interface Judgment {
  id: JudgmentId;
  regionId: RegionId;
  workspaceId: WorkspaceId;
  categoryId: CategoryId | null;
  /** 0 is unrated. */
  rating: Rating;
  note: string | null;
  /** Images beside the note, in the order they were attached; at most four. */
  attachments: readonly Attachment[];
  createdAt: string;
  updatedAt: string;
}

export type Polarity = "unrated" | "negative" | "neutral" | "positive";
