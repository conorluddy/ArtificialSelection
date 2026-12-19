import {
  copyFileSync,
  existsSync,
  lstatSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, extname, isAbsolute, join, resolve } from "node:path";
import {
  SESSION_PATHS,
  SESSION_SCHEMA_VERSION,
  VARIANT_ID_PATTERN,
  VARIANT_IMAGE_PATTERN,
} from "./contract.js";
import { type ImageSize, readImageSize } from "./imageSize.js";
import { validateSession } from "./readSession.js";
import {
  type RoundRecord,
  type SessionBrief,
  type VariantInput,
  type VariantRecord,
  variantInputSchema,
  variantRecordSchema,
} from "./records.js";
import { fail, failWithIssues, ok, type Result } from "./result.js";
import { listFiles, readJson, snapshotFile, writeJson } from "./sessionFiles.js";
import { loadSessionState, roundDirectoryFor, type StudioContext } from "./sessionOperations.js";

// Registers one rendered image as a variant of the round being rendered. The agent makes the image; this writes
// the record beside it, so a malformed record is refused here instead of surfacing later on the review page.

// === TYPES ===

export interface AddedVariant {
  session: string;
  round: number;
  variant: VariantRecord;
  /** True when an earlier variant with the same ID was replaced. */
  replaced: boolean;
  variant_count: number;
  max_variants: number;
}

const EXTENSIONS: Record<ImageSize["format"], string> = { png: "png", jpeg: "jpg", webp: "webp" };

// === PUBLIC API ===

/** Adds or replaces a variant in the latest round, which must still be rendering. */
export function addVariant(context: StudioContext, session: string, input: unknown): Result<AddedVariant> {
  const parsed = variantInputSchema.safeParse(input);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join(".") || "variant"}: ${issue.message}`,
    );
    return fail("INVALID_ARGUMENT", `The variant is invalid: ${problems.join("; ")}.`);
  }
  const open = findRenderingRound(context, session);
  if (!open.ok) {
    return open;
  }
  const { directory, brief, round } = open.value;
  const variantsDirectory = join(roundDirectoryFor(directory, round.number), SESSION_PATHS.variants);
  const source = checkImage(variantsDirectory, parsed.data.image_path, brief.canvas);
  if (!source.ok) {
    return source;
  }
  const existing = readVariantRecords(variantsDirectory);
  const id = parsed.data.id ?? defaultVariantId(source.value, existing);
  const previous = existing.find((variant) => variant.id === id);
  if (!previous && existing.length >= round.max_variants) {
    return fail(
      "STUDIO_ROUND_LIMIT",
      `Round ${round.number} already has ${existing.length} variants, its limit. Replace one by passing its id, or call ready_round.`,
    );
  }
  const placed = placeImage(variantsDirectory, source.value, id, existing);
  if (!placed.ok) {
    return placed;
  }
  const number = previous?.number ?? Math.max(0, ...existing.map((variant) => variant.number)) + 1;
  const record = buildRecord(parsed.data, { id, number, fileName: placed.value.fileName, at: context.now() });
  const recordPath = join(variantsDirectory, `${id}.json`);
  const restoreRecord = snapshotFile(recordPath);
  writeJson(recordPath, record);
  const issues = validateSession(directory);
  if (issues.length > 0) {
    restoreRecord();
    placed.value.undo();
    return failWithIssues("STUDIO_VARIANT_INVALID", `Variant ${id} was not added`, issues);
  }
  // The replaced variant's old image goes, unless another variant still shows it.
  const isOldImageUnused = !existing.some(
    (variant) => variant.id !== id && variant.image === previous?.image,
  );
  if (previous && previous.image !== record.image && isOldImageUnused) {
    rmSync(join(roundDirectoryFor(directory, round.number), previous.image), { force: true });
  }
  return ok({
    session,
    round: round.number,
    variant: record,
    replaced: previous !== undefined,
    variant_count: previous ? existing.length : existing.length + 1,
    max_variants: round.max_variants,
  });
}

/** The valid variant records in a round's variants folder, by file name. */
export function readVariantRecords(variantsDirectory: string): VariantRecord[] {
  return listFiles(variantsDirectory)
    .filter((name) => name.endsWith(".json"))
    .flatMap((name) => {
      const parsed = variantRecordSchema.safeParse(readJson(join(variantsDirectory, name)));
      return parsed.success ? [parsed.data] : [];
    });
}

// === PRIVATE HELPERS ===

/** The session's latest round, provided it is still rendering. */
function findRenderingRound(
  context: StudioContext,
  session: string,
): Result<{ directory: string; brief: SessionBrief; round: RoundRecord }> {
  const found = loadSessionState(context, session);
  if (!found.ok) {
    return found;
  }
  const round = found.value.rounds.at(-1);
  if (!round) {
    return fail("STUDIO_ROUND_MISSING", `Session ${session} has no rounds; call start_round first.`);
  }
  if (round.status !== "rendering") {
    return fail(
      "STUDIO_ROUND_OPEN",
      `Round ${round.number} is ${round.status}, so its variants are fixed. Variants go into a round that is still rendering: once this one is judged, call start_round.`,
    );
  }
  return ok({ directory: found.value.directory, brief: found.value.brief, round });
}

function buildRecord(
  input: VariantInput,
  placement: { id: string; number: number; fileName: string; at: Date },
): VariantRecord {
  return {
    schema_version: SESSION_SCHEMA_VERSION,
    id: placement.id,
    number: placement.number,
    image: `${SESSION_PATHS.variants}/${placement.fileName}`,
    tool: input.tool,
    settings: input.settings ?? {},
    seed: input.seed ?? null,
    responds_to: input.responds_to ?? [],
    ...(input.claims ? { claims: input.claims } : {}),
    created_at: placement.at.toISOString(),
  };
}

interface CheckedImage {
  path: string;
  size: ImageSize;
  isInVariantsDirectory: boolean;
}

function checkImage(
  variantsDirectory: string,
  imagePath: string,
  canvas: { width_px: number; height_px: number },
): Result<CheckedImage> {
  const path = isAbsolute(imagePath) ? imagePath : resolve(variantsDirectory, imagePath);
  if (!existsSync(path) || !statSync(path).isFile()) {
    return fail(
      "STUDIO_VARIANT_IMAGE_MISSING",
      `No image at ${path}. Render it first, then pass its absolute path, or a path relative to ${variantsDirectory}.`,
    );
  }
  const size = readImageSize(path);
  if (!size) {
    return fail(
      "STUDIO_VARIANT_IMAGE_FORMAT",
      `${path} is not a PNG, JPEG or WebP image. Render the variant as one of those.`,
    );
  }
  if (size.widthPx !== canvas.width_px || size.heightPx !== canvas.height_px) {
    return fail(
      "STUDIO_VARIANT_IMAGE_SIZE",
      `${path} is ${size.widthPx}×${size.heightPx} px but the brief's canvas is ${canvas.width_px}×${canvas.height_px} px. Re-render it at exactly the canvas size.`,
    );
  }
  // A link inside the folder is not the image itself: treat it as an outside file and copy what it points at.
  const isInVariantsDirectory =
    !lstatSync(path).isSymbolicLink() && realpathSync(dirname(path)) === realpathSync(variantsDirectory);
  return ok({ path, size, isInVariantsDirectory });
}

/**
 * Uses an image already in the variants folder where it is; copies one from anywhere else in as <id>.<ext>.
 * Never takes a file another variant shows, and never overwrites a file that is not this variant's own.
 */
function placeImage(
  variantsDirectory: string,
  image: CheckedImage,
  id: string,
  existing: VariantRecord[],
): Result<{ fileName: string; undo: () => void }> {
  const imageOf = (fileName: string) => `${SESSION_PATHS.variants}/${fileName}`;
  const extension = EXTENSIONS[image.size.format];
  if (image.isInVariantsDirectory) {
    const fileName = basename(image.path);
    if (!VARIANT_IMAGE_PATTERN.test(imageOf(fileName))) {
      return fail(
        "STUDIO_VARIANT_IMAGE_NAME",
        `"${fileName}" cannot be served to the review page. Use only letters, digits, dot, dash and underscore, with a lowercase .png, .jpg, .jpeg or .webp extension: rename it, e.g. to ${id}.${extension}, and add it again.`,
      );
    }
    const owner = existing.find((variant) => variant.id !== id && variant.image === imageOf(fileName));
    if (owner) {
      return fail(
        "STUDIO_VARIANT_IMAGE_SHARED",
        `${fileName} is already the image of variant ${owner.id}. Render this variant to its own file, or pass id "${owner.id}" to replace that variant.`,
      );
    }
    return ok({ fileName, undo: () => undefined });
  }
  const ownImage = existing.find((variant) => variant.id === id)?.image;
  const fileName = freeFileName(variantsDirectory, id, extension, ownImage);
  const destination = join(variantsDirectory, fileName);
  const overwritten = existsSync(destination) ? readFileSync(destination) : undefined;
  copyFileSync(image.path, destination);
  const undo = () =>
    overwritten ? writeFileSync(destination, overwritten) : rmSync(destination, { force: true });
  return ok({ fileName, undo });
}

/** <id>.<ext>, or <id>-2.<ext> … when that name is taken by a file that is not this variant's current image. */
function freeFileName(
  directory: string,
  id: string,
  extension: string,
  ownImage: string | undefined,
): string {
  for (let suffix = 1; ; suffix += 1) {
    const candidate = suffix === 1 ? `${id}.${extension}` : `${id}-${suffix}.${extension}`;
    if (`${SESSION_PATHS.variants}/${candidate}` === ownImage || !existsSync(join(directory, candidate))) {
      return candidate;
    }
  }
}

/**
 * An image already in the folder names its variant: v03.png is variant v03, and adding it again replaces v03.
 * Anything else gets the next free ID.
 */
function defaultVariantId(image: CheckedImage, existing: VariantRecord[]): string {
  const stem = basename(image.path, extname(image.path));
  return image.isInVariantsDirectory && VARIANT_ID_PATTERN.test(stem) ? stem : nextVariantId(existing);
}

/** v01, v02 … : the first free ID at or after the count, so IDs follow the order variants were added. */
function nextVariantId(existing: VariantRecord[]): string {
  const taken = new Set(existing.map((variant) => variant.id));
  for (let number = existing.length + 1; ; number += 1) {
    const candidate = `v${String(number).padStart(2, "0")}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
}
