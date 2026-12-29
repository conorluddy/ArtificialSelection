// The session folder: the only interface between the agent, which renders variants, and the review page, which
// shows them and records the person's judgments.
//
// <root>/selection/<session>/
//   brief.json                       SessionBrief
//   categories.json                  CategoriesRecord (written by the review page; absent means the defaults)
//   references/references.json       ReferenceManifest, plus the copied files it lists (written by the agent's
//                                    tool and by the review page; never locked)
//   rounds/<NN>/round.json           RoundRecord
//   rounds/<NN>/variants/<id>.json   VariantRecord, beside its image
//   rounds/<NN>/judgments.json       JudgmentsRecord: regions, judgments on them and flags on whole variants
//                                    (written by the review page; locked once judged)
//   rounds/<NN>/attachments/<sha256>.<png|jpg|webp>
//                                    an image the person attached to a note, named by the sha256 of its bytes
//                                    and cited by a judgment (written by the review page; locked once judged)
//   rounds/<NN>/crops/<name>.png     a crop of each marked region; derived, not a record, safe to delete
//
// Field names are snake_case. Timestamps are ISO 8601 strings. The record shapes are in records.ts; this file
// holds only constants, so the review page can import it without the schema library.

/**
 * 1.1.0 added categories.json. 1.2.0 added next_direction to a judged round. 1.3.0 added flags to judgments.json.
 * 1.4.0 added attachments to a judgment, and the round's attachments folder. 1.5.0 added to a reference how it
 * arrived (a file, the review page or a variant), when it last changed, whether it is retired and what the
 * person set on the page.
 * Any 1.x folder is read: one without categories.json has the default categories, a judged round without
 * next_direction has no direction, a judgments.json without flags has none, a judgment without attachments
 * has none, and a reference without the 1.5.0 fields is in use and unchanged since it was added.
 */
export const SESSION_SCHEMA_VERSION = "1.5.0";
export const DEFAULT_MAX_VARIANTS = 12;

export const SESSION_PATHS = {
  root: "selection",
  brief: "brief.json",
  categories: "categories.json",
  references: "references",
  referenceManifest: "references/references.json",
  rounds: "rounds",
  roundFile: "round.json",
  variants: "variants",
  judgmentsFile: "judgments.json",
  crops: "crops",
  attachments: "attachments",
} as const;

/**
 * The categories a session has until the person changes them. The review page shows the first four when a
 * region is marked, so the order matters.
 */
export const DEFAULT_CATEGORIES: readonly { id: string; name: string; guidance: string }[] = [
  {
    id: "typography",
    name: "Typography",
    guidance: "Look at typeface, scale, weight, line breaks and hierarchy.",
  },
  {
    id: "colour",
    name: "Colour",
    guidance: "Look at palette, contrast, balance and how colour directs attention.",
  },
  {
    id: "layout",
    name: "Layout",
    guidance: "Look at composition, alignment, margins, rhythm, density and breathing room.",
  },
  {
    id: "imagery",
    name: "Imagery",
    guidance: "Look at subject, crop, treatment, texture and how it supports the message.",
  },
  {
    id: "hierarchy",
    name: "Hierarchy",
    guidance: "Look at what reads first, second and third, and whether that order matches what matters.",
  },
  {
    id: "tone",
    name: "Tone",
    guidance: "Look at the overall mood and whether it matches the direction in the brief.",
  },
];

/** What the person can say about a whole variant: worth continuing, or not to be continued. No entry means neither. */
export const VARIANT_FLAGS = ["pick", "reject"] as const;
export type VariantFlag = (typeof VARIANT_FLAGS)[number];

export const ROUND_DIRECTION_IDS = ["wild", "explore", "refine", "polish"] as const;
export type RoundDirection = (typeof ROUND_DIRECTION_IDS)[number];

/**
 * How widely the next round explores, widest first. The person may choose one when sending a round; the
 * instruction is what the agent is told in place of the general advice.
 */
export const ROUND_DIRECTIONS: readonly { id: RoundDirection; label: string; instruction: string }[] = [
  {
    id: "wild",
    label: "Wild",
    instruction: "Try approaches unrelated to this round, inside the brief and the fixed references.",
  },
  {
    id: "explore",
    label: "Explore",
    instruction: "Take what was rated 4 or 5 as a starting point for new directions.",
  },
  {
    id: "refine",
    label: "Refine",
    instruction:
      "Stay close to the designs that have a region rated 4 or 5 or a region with a note, and vary one aspect at a time.",
  },
  {
    id: "polish",
    label: "Polish",
    instruction: "Change only what the notes ask to be corrected.",
  },
];

/** The label and instruction of a direction id. */
export function roundDirectionFor(id: RoundDirection): {
  id: RoundDirection;
  label: string;
  instruction: string;
} {
  const found = ROUND_DIRECTIONS.find((direction) => direction.id === id);
  if (!found) {
    throw new Error(`Unknown round direction ${id}; expected one of ${ROUND_DIRECTION_IDS.join(", ")}.`);
  }
  return found;
}

/** A session folder name; also what the tools accept as `session`. */
export const SESSION_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,79}$/;
/** A round folder: two digits, 01 upwards. */
export const ROUND_DIRECTORY_PATTERN = /^\d{2}$/;
/** A variant ID: also its JSON file name and image stem. */
export const VARIANT_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
/** A file the review page will serve: letters, digits, dot, dash and underscore only, so its URL needs no escaping. */
export const SAFE_FILE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
/** A variant's image, relative to the round folder; its name is a safe file name. */
export const VARIANT_IMAGE_PATTERN = /^variants\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.(png|jpg|jpeg|webp)$/;

/** An image attached to a note, inside the round's attachments folder: the sha256 of its bytes, then its format. */
export const ATTACHMENT_FILE_PATTERN = /^[0-9a-f]{64}\.(png|jpg|webp)$/;
/** The file name of an attachment with this content: sending the same image twice gives the same name. */
export function attachmentFileName(sha256: string, format: "png" | "jpeg" | "webp"): string {
  return `${sha256}.${format === "jpeg" ? "jpg" : format}`;
}
export const MAX_ATTACHMENTS_PER_JUDGMENT = 4;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
/** How many images a ready round keeps that no judgment cites yet; storing another removes the oldest beyond it. */
export const MAX_UNCITED_ATTACHMENTS = 16;

/** Why an image is not taken, in the same words from the server and from the page with no server behind it. */
export const ATTACHMENT_REFUSALS = {
  format:
    "Only a PNG, JPEG or WebP image can be attached to a note. Save or export the image as one of those and attach it again.",
  tooLarge: `An image on a note can be at most ${MAX_ATTACHMENT_BYTES / (1024 * 1024)} MB. Attach a smaller copy, or a crop of the part that matters.`,
  tooMany: `A note holds at most ${MAX_ATTACHMENTS_PER_JUDGMENT} images. Remove one before adding another.`,
} as const;

export const MAX_REFERENCE_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Why an image is not taken as a reference, in the same words from the server and from the page with no server. */
export const REFERENCE_REFUSALS = {
  format:
    "Only a PNG, JPEG or WebP image can be added as a reference here. Save or export the image as one of those and add it again, or give another kind of file to your agent.",
  tooLarge: `A reference added here can be at most ${MAX_REFERENCE_UPLOAD_BYTES / (1024 * 1024)} MB. Add a smaller copy.`,
} as const;

/** rounds/01, rounds/02 … for a round number. */
export function roundDirectoryName(roundNumber: number): string {
  return String(roundNumber).padStart(2, "0");
}
