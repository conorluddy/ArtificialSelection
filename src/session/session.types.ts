import type {
  CategoriesRecord,
  JudgmentsRecord,
  ReferenceManifest,
  RoundRecord,
  SessionBrief,
  VariantRecord,
} from "./records.js";

// A session as read from disk, and the problems found in it.

// === LOADED SESSION ===

/** One session read from disk. Documents that failed to parse or schema-check are absent. */
export interface LoadedSession {
  id: string;
  brief: SessionBrief | undefined;
  references: ReferenceManifest | undefined;
  /** Absent when the folder has no categories.json, which means the default list. */
  categories: CategoriesRecord | undefined;
  /** Relative to references/, with each file's sha256. */
  referenceFiles: ReadonlyMap<string, string>;
  rounds: LoadedRound[];
}

export interface LoadedRound {
  /** The folder name, e.g. "01". */
  directory: string;
  round: RoundRecord | undefined;
  variants: LoadedVariant[];
  judgments: JudgmentsRecord | undefined;
  /** Every file under the round folder, relative to it, e.g. variants/v01.png. */
  files: ReadonlySet<string>;
  /** Each file directly inside attachments/, by name, with its sha256. */
  attachmentFiles: ReadonlyMap<string, string>;
}

export interface LoadedVariant {
  /** The file stem, which must match the record's id. */
  fileId: string;
  variant: VariantRecord | undefined;
}

// === ISSUES ===

/** Machine-parseable, with where it was found: `file` relative to the session folder, `path` a JSON pointer. */
export interface SessionIssue {
  code: SessionIssueCode;
  message: string;
  retryable: boolean;
  file: string;
  path: string;
  suggestion?: string;
}

export type SessionIssueCode =
  | "STUDIO_SCHEMA_INVALID"
  | "STUDIO_SESSION_UNREADABLE"
  | "STUDIO_SESSION_ID"
  | "STUDIO_BRIEF_MISSING"
  | "STUDIO_REFERENCE_MISSING"
  | "STUDIO_REFERENCE_CHANGED"
  | "STUDIO_REFERENCE_DUPLICATE"
  | "STUDIO_ROUND_MISSING"
  | "STUDIO_ROUND_SEQUENCE"
  | "STUDIO_ROUND_NUMBER"
  | "STUDIO_ROUND_OPEN"
  | "STUDIO_ROUND_LIMIT"
  | "STUDIO_VARIANT_COUNT"
  | "STUDIO_VARIANT_ID"
  | "STUDIO_VARIANT_NUMBER"
  | "STUDIO_VARIANT_IMAGE"
  | "STUDIO_VARIANT_RESPONDS_TO"
  | "STUDIO_JUDGMENTS_ROUND"
  | "STUDIO_JUDGMENTS_EARLY"
  | "STUDIO_JUDGMENTS_LOCK"
  | "STUDIO_JUDGMENTS_REFERENCE"
  | "STUDIO_JUDGMENTS_DUPLICATE"
  | "STUDIO_ATTACHMENT_MISSING"
  | "STUDIO_ATTACHMENT_CHANGED";
