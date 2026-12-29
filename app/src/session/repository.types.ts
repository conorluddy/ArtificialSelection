import type { CategoryId, JudgmentId, RegionId, RoundId, VariantId, WorkspaceId } from "../domain/ids";
import type { Result } from "../domain/result";
import type {
  Attachment,
  Category,
  Judgment,
  Reference,
  Region,
  RegionRect,
  Round,
  Variant,
  VariantFlag,
  Workspace,
} from "../domain/studio.types";
import type { SentRound } from "./sessionClient";

// The contract screens program against: one open studio session. Every method resolves to a Result; none throws.
// Region and judgment writes apply at once and reach the server shortly after (see SaveStatus).

// === OBSERVABLE SIDE EFFECTS ===

export type RecordKind = "workspace" | "round" | "region" | "judgment" | "flag" | "category" | "reference";

export interface Change {
  action: "created" | "updated" | "deleted";
  record: RecordKind;
  id: string;
}

/** What a write returns: the result, what it touched, and anything worth telling the person. */
export interface Mutation<T> {
  data: T;
  changes: readonly Change[];
  warnings: readonly string[];
}

// === INPUTS ===

export type WorkspaceEdit = Partial<Pick<Workspace, "categoryOrder">>;

export interface NewRegion {
  id: RegionId;
  variantId: VariantId;
  rect: RegionRect;
  elementLabel: string | null;
}

/** Everything needed to undo a region deletion with `restoreRegion`. */
export interface DeletedRegion {
  region: Region;
  judgments: readonly Judgment[];
}

/** A judgment needs a rating, a note or an image; delete it to clear it. */
export interface NewJudgment {
  id: JudgmentId;
  regionId: RegionId;
  categoryId: CategoryId | null;
  rating: Judgment["rating"];
  note: string | null;
  /** Images from `attachImage`. Left out, the judgment keeps the ones it has. */
  attachments?: readonly Attachment[];
}

/** What the person gives a reference on the page. */
export interface ReferenceDetails {
  role: Reference["role"];
  /** Stored as typed; empty means no note. */
  note: string | null;
}

/** `isNew` false: the image was already a reference of the session, returned as it stands and unchanged. */
export interface AddedReference {
  reference: Reference;
  isNew: boolean;
}

// === REPOSITORY ===

export interface StudioRepository {
  getWorkspace(id: WorkspaceId): Promise<Result<Workspace>>;
  /** Category order is written to the session folder; a refused write leaves the order as it was. */
  updateWorkspace(id: WorkspaceId, edit: WorkspaceEdit): Promise<Result<Mutation<Workspace>>>;

  /**
   * Adds an image the person dropped, pasted or chose as a reference, with the role and note they gave it.
   * `fileName` is null for a paste. Allowed whatever the rounds' status. Refused when it is not a PNG, JPEG or
   * WebP, or is too large.
   */
  addReference(
    image: Blob,
    fileName: string | null,
    details: ReferenceDetails,
  ): Promise<Result<Mutation<AddedReference>>>;
  /** "Use as reference": a variant of this session becomes a reference, with the role and note the person gave. */
  addVariantReference(
    variantId: VariantId,
    details: ReferenceDetails,
  ): Promise<Result<Mutation<AddedReference>>>;
  /** The person's note and role for a reference, and whether it is retired. Applies from the next round. */
  updateReference(
    id: string,
    edit: ReferenceDetails & { isRetired: boolean },
  ): Promise<Result<Mutation<Reference>>>;

  /** Oldest first. */
  listRounds(workspaceId: WorkspaceId): Promise<Result<readonly Round[]>>;
  getRound(id: RoundId): Promise<Result<Round>>;
  /** In sheet order. A rendering round lists the variants that have landed so far. */
  listVariants(roundId: RoundId): Promise<Result<readonly Variant[]>>;
  /** Sends a ready round to the agent with an optional note and direction. Its judgments lock. */
  judgeRound(id: RoundId, sent: SentRound): Promise<Result<Mutation<Round>>>;

  /** Picks or rejects a variant of a ready round, or clears its flag with null. Touches no region and no judgment. */
  setFlag(variantId: VariantId, flag: VariantFlag | null): Promise<Result<Mutation<VariantFlag | null>>>;
  /** The flags on a round's variants; a variant that is not in the map has none. */
  listFlags(roundId: RoundId): Promise<Result<ReadonlyMap<VariantId, VariantFlag>>>;

  /** Creates or edits a region on a ready round; a new one gets the next session-wide number. */
  saveRegion(input: NewRegion): Promise<Result<Mutation<Region>>>;
  /** Removes the region and its judgments, returning what `restoreRegion` needs. */
  deleteRegion(id: RegionId): Promise<Result<Mutation<DeletedRegion>>>;
  restoreRegion(deleted: DeletedRegion): Promise<Result<Mutation<Region>>>;
  listRegions(
    query: { workspaceId: WorkspaceId } | { variantId: VariantId },
  ): Promise<Result<readonly Region[]>>;

  /**
   * Stores an image in the region's round, ready to be named by a judgment through `saveJudgment`. Changes no
   * judgment itself. Refused when the file is not a PNG, JPEG or WebP, is too large, or the round is not ready.
   */
  attachImage(regionId: RegionId, image: Blob): Promise<Result<Attachment>>;

  /** Touches only the judgment it names. */
  saveJudgment(input: NewJudgment): Promise<Result<Mutation<Judgment>>>;
  deleteJudgment(id: JudgmentId): Promise<Result<Mutation<Judgment>>>;
  listJudgments(
    query: { workspaceId: WorkspaceId } | { regionId: RegionId },
  ): Promise<Result<readonly Judgment[]>>;

  /** New categories join the end of the order. Archive is `isArchived`; rename keeps the ID. Written to the session folder. */
  saveCategory(category: Category): Promise<Result<Mutation<Category>>>;
  /** In the session's category order, archived ones included. */
  listCategories(workspaceId: WorkspaceId): Promise<Result<readonly Category[]>>;
}
