import { SESSION_SCHEMA_VERSION } from "@session/contract";
import type {
  AttachmentRecord,
  CategoriesRecord,
  CategoryRecord,
  JudgmentRecord,
  ReferenceEntry,
  RegionRecord,
  RoundRecord,
  SessionBrief,
  SessionRating,
  VariantRecord,
} from "@session/records";
import { asId, type CategoryId, type RoundId, type VariantId, type WorkspaceId } from "../domain/ids";
import type {
  Attachment,
  Brief,
  Category,
  Judgment,
  JudgmentSnapshot,
  Reference,
  ReferenceArrival,
  Region,
  RegionRect,
  Round,
  Variant,
} from "../domain/studio.types";
import type { RoundDocument } from "./sessionClient";

// The one boundary between the session folder contract (snake_case, on disk) and the app's domain (camelCase).

// === TYPES ===

/** One round as the server described it, with its folder name. */
export interface LoadedRoundDocument extends RoundDocument {
  directory: string;
}

// === PUBLIC API ===

export function roundDirectoryOf(number: number): string {
  return String(number).padStart(2, "0");
}

/** "01-v03": variant file stems repeat across rounds, so the domain ID carries the round folder. */
export function variantIdOf(directory: string, variantFileId: string): VariantId {
  return asId<VariantId>(`${directory}-${variantFileId}`);
}

/** Splits a domain variant ID back into its round folder and file stem. */
export function parseVariantId(variantId: string): { directory: string; fileId: string } | null {
  const match = /^(\d{2})-(.+)$/.exec(variantId);
  return match?.[1] && match[2] ? { directory: match[1], fileId: match[2] } : null;
}

export function toBrief(brief: SessionBrief, maxVariantsDefault: number): Brief {
  return {
    direction: brief.direction,
    requiredCopy: brief.required_copy,
    canvas: { widthPx: brief.canvas.width_px, heightPx: brief.canvas.height_px },
    maxVariants: brief.max_variants ?? maxVariantsDefault,
  };
}

export function toReference(entry: ReferenceEntry, imageUrl: string): Reference {
  return {
    id: entry.id,
    imageUrl,
    role: entry.role,
    note: entry.note,
    provenance: toArrival(entry.provenance),
    isRetired: Boolean(entry.retired_at),
    fileName: entry.file,
    isImage: PREVIEWABLE_FILE.test(entry.file),
    addedAt: entry.added_at,
  };
}

export function toRound(
  workspaceId: WorkspaceId,
  brief: Brief,
  document: LoadedRoundDocument,
  allRounds: readonly LoadedRoundDocument[],
): Round {
  const record: RoundRecord = document.round;
  const previous = allRounds.find((candidate) => candidate.round.number === record.number - 1);
  return {
    id: asId<RoundId>(document.directory),
    workspaceId,
    number: record.number,
    name: null,
    status: record.status,
    parent: previous ? { kind: "round", roundId: asId<RoundId>(previous.directory) } : { kind: "root" },
    inputs: {
      brief,
      direction: brief.direction,
      requestedCount: record.max_variants,
      selectedJudgments: respondedJudgments(document, allRounds),
    },
    summary: record.summary,
    personNote: record.status === "judged" ? record.person_note : null,
    // Only the stored value counts: a sentence from an old breadth preset in the note is not read as a direction.
    nextDirection: record.status === "judged" ? (record.next_direction ?? null) : null,
    createdAt: record.created_at,
  };
}

export function toVariant(directory: string, record: VariantRecord, imageUrl: string): Variant {
  return {
    id: variantIdOf(directory, record.id),
    roundId: asId<RoundId>(directory),
    number: record.number,
    artwork: { imageUrl },
    tool: record.tool,
  };
}

export function toRegion(workspaceId: WorkspaceId, directory: string, record: RegionRecord): Region {
  return {
    id: asId(record.id),
    variantId: variantIdOf(directory, record.variant_id),
    roundId: asId<RoundId>(directory),
    workspaceId,
    number: record.number,
    rect: toRect(record.rect),
    elementLabel: record.element_label,
    createdAt: record.created_at,
  };
}

export function toAttachment(record: AttachmentRecord, imageUrl: string): Attachment {
  return { file: record.file, imageUrl, widthPx: record.width_px, heightPx: record.height_px };
}

/** `attachmentUrl` gives where the browser loads one of the judgment's images, by its file name. */
export function toJudgment(
  workspaceId: WorkspaceId,
  record: JudgmentRecord,
  attachmentUrl: (file: string) => string,
): Judgment {
  return {
    id: asId(record.id),
    regionId: asId(record.region_id),
    workspaceId,
    categoryId: record.category ? asId<CategoryId>(record.category.id) : null,
    rating: record.rating,
    note: record.note,
    attachments: (record.attachments ?? []).map((attachment) =>
      toAttachment(attachment, attachmentUrl(attachment.file)),
    ),
    createdAt: record.created_at,
    updatedAt: record.updated_at,
  };
}

export function fromRegion(region: Region, variantFileId: string): RegionRecord {
  return {
    id: region.id,
    variant_id: variantFileId,
    number: region.number,
    rect: {
      x_px: Math.round(region.rect.xPx),
      y_px: Math.round(region.rect.yPx),
      width_px: Math.max(1, Math.round(region.rect.widthPx)),
      height_px: Math.max(1, Math.round(region.rect.heightPx)),
    },
    element_label: region.elementLabel,
    created_at: region.createdAt,
  };
}

export function toCategory(workspaceId: WorkspaceId, record: CategoryRecord): Category {
  return {
    id: asId<CategoryId>(record.id),
    workspaceId,
    name: record.name,
    guidance: record.guidance,
    isArchived: record.archived,
  };
}

/** The whole list as categories.json holds it; the array's order is the person's order. */
export function fromCategories(categories: readonly Category[]): CategoriesRecord {
  return {
    schema_version: SESSION_SCHEMA_VERSION,
    categories: categories.map(({ id, name, guidance, isArchived }) => ({
      id,
      name,
      guidance,
      archived: isArchived,
    })),
  };
}

/** The category is copied as a snapshot, so the agent reads the wording the person judged with. */
export function fromJudgment(judgment: Judgment, category: Category | undefined): JudgmentRecord {
  return {
    id: judgment.id,
    region_id: judgment.regionId,
    rating: judgment.rating as SessionRating,
    note: judgment.note,
    category: category ? { id: category.id, name: category.name, guidance: category.guidance } : null,
    // Left out when there are none, so a judgment without images is written as it was before images existed.
    ...(judgment.attachments.length > 0
      ? {
          attachments: judgment.attachments.map(({ file, widthPx, heightPx }) => ({
            file,
            width_px: widthPx,
            height_px: heightPx,
          })),
        }
      : {}),
    created_at: judgment.createdAt,
    updated_at: judgment.updatedAt,
  };
}

// === PRIVATE HELPERS ===

/** The formats the page shows as an image; any other reference is listed by name. */
const PREVIEWABLE_FILE = /\.(png|jpe?g|webp)$/i;

function toArrival(provenance: ReferenceEntry["provenance"]): ReferenceArrival {
  switch (provenance.kind) {
    case "file":
      return { kind: "file", sourcePath: provenance.source_path };
    case "page":
      return { kind: "page", fileName: provenance.file_name };
    case "variant":
      return {
        kind: "variant",
        session: provenance.session,
        round: provenance.round,
        variantFileId: provenance.variant_id,
      };
  }
}

function toRect(rect: RegionRecord["rect"]): RegionRect {
  return { xPx: rect.x_px, yPx: rect.y_px, widthPx: rect.width_px, heightPx: rect.height_px };
}

/** Every earlier judgment any of the round's variants names in `responds_to`, in first-mention order. */
function respondedJudgments(
  document: LoadedRoundDocument,
  allRounds: readonly LoadedRoundDocument[],
): JudgmentSnapshot[] {
  const ids = [...new Set(document.variants.flatMap((variant) => variant.responds_to))];
  return ids.flatMap((judgmentId) => {
    for (const source of allRounds) {
      const judgment = source.judgments?.judgments.find((candidate) => candidate.id === judgmentId);
      const region = source.judgments?.regions.find((candidate) => candidate.id === judgment?.region_id);
      if (judgment && region) {
        return [
          {
            judgmentId: asId(judgment.id),
            source: {
              roundId: asId<RoundId>(source.directory),
              variantId: variantIdOf(source.directory, region.variant_id),
              regionId: asId(region.id),
              rect: toRect(region.rect),
            },
            rating: judgment.rating,
            note: judgment.note,
            category: judgment.category
              ? { ...judgment.category, id: asId<CategoryId>(judgment.category.id) }
              : null,
          },
        ];
      }
    }
    return [];
  });
}
