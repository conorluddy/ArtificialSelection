import * as z from "zod";
import {
  ATTACHMENT_FILE_PATTERN,
  MAX_ATTACHMENTS_PER_JUDGMENT,
  ROUND_DIRECTION_IDS,
  SAFE_FILE_NAME_PATTERN,
  SESSION_ID_PATTERN,
  VARIANT_FLAGS,
  VARIANT_ID_PATTERN,
  VARIANT_IMAGE_PATTERN,
} from "./contract.js";

// One schema per file in the session folder. Each gives the TypeScript type, the check applied when the file is
// read, and (through the *Input schemas) the shape of the MCP tool that writes it, so the three cannot drift.
// Objects are strict: an unknown field is an error, not something silently carried.

// === SHARED FIELDS ===

const schemaVersion = z.string().regex(/^1\./, "expected a 1.x schema_version");
const timestamp = z.iso.datetime({ offset: true });
const pixelCount = z.int().min(16).max(8192);

export const sessionIdSchema = z
  .string()
  .regex(SESSION_ID_PATTERN, "use lowercase letters, digits, - and _, starting with a letter or digit");

// === BRIEF ===

/** What the agent supplies when it opens a session. */
export const briefInputSchema = z.strictObject({
  title: z.string().min(1).max(80).describe("Short name for the piece, shown at the top of the review page."),
  direction: z.string().describe("The look and feel being aimed for, in the person's terms."),
  required_copy: z.array(z.string()).describe("Text every variant must carry, rendered exactly, in order."),
  canvas: z
    .strictObject({ width_px: pixelCount, height_px: pixelCount })
    .describe("Every variant image must be exactly this size."),
  max_variants: z
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe("Upper limit on variants per round; 12 when absent. You choose how many up to it."),
});

export const sessionBriefSchema = briefInputSchema.extend({
  schema_version: schemaVersion,
  created_at: timestamp,
});

// === REFERENCES ===

/** fixed: appears unaltered in every variant. guide: steers the look only. */
export const referenceRoleSchema = z.enum(["fixed", "guide"]);

/** How a reference arrived. It says where the file came from when it was added; nothing checks it later. */
export const referenceProvenanceSchema = z.discriminatedUnion("kind", [
  /** A file the agent was given. */
  z.strictObject({ kind: z.literal("file"), source_path: z.string().min(1) }),
  /** An image the person added on the review page; `file_name` is the browser's name for it, null for a paste. */
  z.strictObject({ kind: z.literal("page"), file_name: z.string().min(1).nullable() }),
  /** A variant's image, of this session or another under the same root. */
  z.strictObject({
    kind: z.literal("variant"),
    session: sessionIdSchema,
    round: z.int().min(1).max(99),
    variant_id: z.string().regex(VARIANT_ID_PATTERN),
  }),
]);

/** What the person can set on the review page, and the agent's tool then leaves alone. */
export const referencePageFieldSchema = z.enum(["note", "role"]);

export const referenceEntrySchema = z.strictObject({
  id: z.string().regex(VARIANT_ID_PATTERN),
  /** A file name inside references/. */
  file: z.string().regex(SAFE_FILE_NAME_PATTERN),
  role: referenceRoleSchema,
  /** sha256 of the copied file, so a changed file is caught. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  provenance: referenceProvenanceSchema,
  /** The person's own words about it, kept apart from anything the agent observes. */
  note: z.string().nullable(),
  added_at: timestamp,
  /** When the note, the role or the retirement last changed. Absent, as in every entry before 1.5.0: never. */
  changed_at: timestamp.optional(),
  /** When the person retired it: kept, shown, no longer followed. Absent or null: in use. */
  retired_at: timestamp.nullable().optional(),
  /** Which of the note and the role the person last set on the review page. Absent: neither. */
  set_on_page: z.array(referencePageFieldSchema).optional(),
});

/** What the review page sends to change a reference: all of what the person can set. */
export const referenceEditSchema = z.strictObject({
  role: referenceRoleSchema,
  note: z.string().nullable(),
  retired: z.boolean(),
});

/** What the review page sends to make a variant of this session a reference. */
export const variantReferenceSchema = z.strictObject({
  round: z.int().min(1).max(99),
  variant_id: z.string().regex(VARIANT_ID_PATTERN),
});

export const referenceManifestSchema = z.strictObject({
  schema_version: schemaVersion,
  references: z.array(referenceEntrySchema),
});

// === CATEGORIES ===

/** One thing the person looks at, in their words. Archived ones stay in the list but are no longer offered. */
export const categoryRecordSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  /** What to look at under this category; the agent designs towards it. */
  guidance: z.string(),
  archived: z.boolean(),
});

/** The person's category list. The array's order is the order they are offered in. */
export const categoriesRecordSchema = z.strictObject({
  schema_version: schemaVersion,
  categories: z
    .array(categoryRecordSchema)
    .refine((categories) => hasNoRepeats(categories.map(({ id }) => id)), "category IDs must not repeat")
    // An archived category may share a name with one in use: the person can archive "Layout" and start another.
    .refine(
      (categories) =>
        hasNoRepeats(
          categories.filter(({ archived }) => !archived).map(({ name }) => name.trim().toLowerCase()),
        ),
      "names of categories that are not archived must not repeat, whatever their case",
    ),
});

function hasNoRepeats(values: string[]): boolean {
  return new Set(values).size === values.length;
}

// === ROUNDS ===

const roundBase = {
  schema_version: schemaVersion,
  /** Matches the folder: 1 lives in rounds/01. */
  number: z.int().min(1).max(99),
  /** Copied from the brief when the round starts, so a later brief edit leaves the round interpretable. */
  max_variants: z.int().min(1).max(100),
  created_at: timestamp,
};

/** The agent is still rendering: variants may be partial and the summary may be unwritten. */
const renderingRoundSchema = z.strictObject({
  ...roundBase,
  status: z.literal("rendering"),
  variant_count: z.int().min(0),
  summary: z.string().nullable(),
});

/** Every variant is on disk; the person can judge. */
const readyRoundSchema = z.strictObject({
  ...roundBase,
  status: z.literal("ready"),
  variant_count: z.int().min(1),
  /** What the agent changed and why, including why it chose this many variants. */
  summary: z.string().min(1),
  ready_at: timestamp,
});

/** How widely the next round explores: the person's choice when sending a round. */
export const roundDirectionSchema = z.enum(ROUND_DIRECTION_IDS);

/** The person sent the round to the agent. Its judgments are locked. */
const judgedRoundSchema = z.strictObject({
  ...roundBase,
  status: z.literal("judged"),
  variant_count: z.int().min(1),
  summary: z.string().min(1),
  ready_at: timestamp,
  judged_at: timestamp,
  /** The person's note on the whole round, if any. */
  person_note: z.string().nullable(),
  /** The direction for the round after this one; null or absent (a round judged before 1.2.0) means none. */
  next_direction: roundDirectionSchema.nullable().optional(),
});

export const roundRecordSchema = z.discriminatedUnion("status", [
  renderingRoundSchema,
  readyRoundSchema,
  judgedRoundSchema,
]);

// === VARIANTS ===

const claimSchema = z.strictObject({ figure: z.string().min(1), source: z.string().min(1) });

/** How one variant was made; everything about a variant the agent chooses. */
const variantProvenance = {
  tool: z
    .string()
    .min(1)
    .max(120)
    .describe("The program or library that rendered the image, with its version."),
  settings: z
    .record(z.string(), z.json())
    .describe("Whatever is needed to remake it: fonts, palette, layout parameters."),
  seed: z.int().nullable().describe("The random seed, or null when none was used."),
  responds_to: z
    .array(z.string().min(1))
    .refine((ids) => new Set(ids).size === ids.length, "judgment IDs must not repeat")
    .describe("Judgment IDs from earlier rounds this variant acts on; empty for a fresh direction."),
  claims: z
    .array(claimSchema)
    .optional()
    .describe("A source for each figure shown in the variant; never invent figures."),
};

export const variantRecordSchema = z.strictObject({
  schema_version: schemaVersion,
  /** Matches the file name: variants/<id>.json. */
  id: z.string().regex(VARIANT_ID_PATTERN),
  /** 1-based position on the sheet: 7 shows as V-07. */
  number: z.int().min(1),
  /** Relative to the round folder, e.g. variants/v01.png. */
  image: z.string().regex(VARIANT_IMAGE_PATTERN),
  ...variantProvenance,
  created_at: timestamp,
});

/** What the agent supplies to register one rendered image. */
export const variantInputSchema = z.strictObject({
  image_path: z
    .string()
    .min(1)
    .describe("The rendered PNG, JPEG or WebP: absolute, or relative to the round's variants folder."),
  id: z
    .string()
    .regex(VARIANT_ID_PATTERN)
    .optional()
    .describe(
      "Defaults to the image's file name without its extension when the image is already in the variants folder (v03.png is v03), otherwise v01, v02 … in the order added. Reusing an ID replaces that variant.",
    ),
  tool: variantProvenance.tool,
  settings: variantProvenance.settings.optional(),
  seed: variantProvenance.seed.optional(),
  responds_to: variantProvenance.responds_to.optional(),
  claims: variantProvenance.claims,
});

// === JUDGMENTS ===

/** 0 is unrated; 1 strongest dislike through 5 strongest like. */
const ratingSchema = z.literal([0, 1, 2, 3, 4, 5]);

export const regionRecordSchema = z.strictObject({
  id: z.string().min(1),
  variant_id: z.string().min(1),
  /** Sequential label across the session: 1 shows as M-01. */
  number: z.int().min(1),
  /** In image pixels. */
  rect: z.strictObject({
    x_px: z.number().min(0),
    y_px: z.number().min(0),
    width_px: z.number().gt(0),
    height_px: z.number().gt(0),
  }),
  /** Set when the person clicked a detectable element rather than drawing. */
  element_label: z.string().nullable(),
  created_at: timestamp,
});

/** An image the person attached to a note: their reference for that region under that category. */
export const attachmentRecordSchema = z.strictObject({
  /** A file name inside the round's attachments folder. */
  file: z.string().regex(ATTACHMENT_FILE_PATTERN),
  width_px: z.int().min(1),
  height_px: z.int().min(1),
});

/** One opinion about one region: a rating, a note, images or any of them, with an optional category snapshot. */
export const judgmentRecordSchema = z.strictObject({
  id: z.string().min(1),
  region_id: z.string().min(1),
  rating: ratingSchema,
  note: z.string().nullable(),
  category: z
    .strictObject({ id: z.string().min(1), name: z.string().min(1), guidance: z.string() })
    .nullable(),
  /** Absent in a judgment written before 1.4.0, which means no images. */
  attachments: z
    .array(attachmentRecordSchema)
    .max(MAX_ATTACHMENTS_PER_JUDGMENT)
    .refine((attachments) => hasNoRepeats(attachments.map(({ file }) => file)), "attachments must not repeat")
    .optional(),
  created_at: timestamp,
  updated_at: timestamp,
});

/** The person's verdict on a whole variant. It needs no region; a variant has at most one. */
export const flagRecordSchema = z.strictObject({
  variant_id: z.string().min(1),
  flag: z.enum(VARIANT_FLAGS),
});

export const judgmentsRecordSchema = z.strictObject({
  schema_version: schemaVersion,
  round: z.int().min(1),
  /** True once the round is judged; nothing may change afterwards. */
  locked: z.boolean(),
  regions: z.array(regionRecordSchema),
  judgments: z.array(judgmentRecordSchema),
  /** Absent in a file written before 1.3.0, which means no flags. */
  flags: z.array(flagRecordSchema).optional(),
});

// === TYPES ===

export type BriefInput = z.infer<typeof briefInputSchema>;
export type SessionBrief = z.infer<typeof sessionBriefSchema>;
export type ReferenceRole = z.infer<typeof referenceRoleSchema>;
export type ReferenceEntry = z.infer<typeof referenceEntrySchema>;
export type ReferenceProvenance = z.infer<typeof referenceProvenanceSchema>;
export type ReferenceEdit = z.infer<typeof referenceEditSchema>;
export type ReferenceManifest = z.infer<typeof referenceManifestSchema>;
export type CategoryRecord = z.infer<typeof categoryRecordSchema>;
export type CategoriesRecord = z.infer<typeof categoriesRecordSchema>;
export type RenderingRound = z.infer<typeof renderingRoundSchema>;
export type ReadyRound = z.infer<typeof readyRoundSchema>;
export type JudgedRound = z.infer<typeof judgedRoundSchema>;
export type RoundRecord = z.infer<typeof roundRecordSchema>;
export type RoundStatus = RoundRecord["status"];
export type { RoundDirection } from "./contract.js";
export type VariantRecord = z.infer<typeof variantRecordSchema>;
export type VariantInput = z.infer<typeof variantInputSchema>;
export type SessionRating = z.infer<typeof ratingSchema>;
export type RegionRecord = z.infer<typeof regionRecordSchema>;
export type AttachmentRecord = z.infer<typeof attachmentRecordSchema>;
export type JudgmentRecord = z.infer<typeof judgmentRecordSchema>;
export type FlagRecord = z.infer<typeof flagRecordSchema>;
export type { VariantFlag } from "./contract.js";
export type JudgmentsRecord = z.infer<typeof judgmentsRecordSchema>;
