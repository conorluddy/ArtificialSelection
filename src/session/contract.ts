// The session folder: the only interface between the agent, which renders variants, and the review page, which
// shows them and records the person's judgments.
//
// <root>/selection/<session>/
//   brief.json                       SessionBrief
//   references/references.json       ReferenceManifest, plus the copied files it lists
//   rounds/<NN>/round.json           RoundRecord
//   rounds/<NN>/variants/<id>.json   VariantRecord, beside its image
//   rounds/<NN>/judgments.json       JudgmentsRecord (written by the review page; locked once judged)
//
// Field names are snake_case. Timestamps are ISO 8601 strings. The record shapes are in records.ts; this file
// holds only constants, so the review page can import it without the schema library.

export const SESSION_SCHEMA_VERSION = "1.0.0";
export const DEFAULT_MAX_VARIANTS = 12;

export const SESSION_PATHS = {
  root: "selection",
  brief: "brief.json",
  references: "references",
  referenceManifest: "references/references.json",
  rounds: "rounds",
  roundFile: "round.json",
  variants: "variants",
  judgmentsFile: "judgments.json",
} as const;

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

/** rounds/01, rounds/02 … for a round number. */
export function roundDirectoryName(roundNumber: number): string {
  return String(roundNumber).padStart(2, "0");
}
