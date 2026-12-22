import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { SESSION_PATHS } from "./contract.js";
import { readImageSize } from "./imageSize.js";
import type { JudgmentsRecord, RegionRecord, VariantRecord } from "./records.js";

// A crop of each region the person marked, so the agent sees the detail a judgment is about instead of working
// it out from pixel coordinates. Crops are derived files (rounds/<NN>/crops/…), not records: nothing validates
// them and deleting them loses nothing, because they are made again from the variant image and the judgments.

// === TYPES ===

/** A rectangle in image pixels. */
export interface PixelRect {
  x_px: number;
  y_px: number;
  width_px: number;
  height_px: number;
}

export interface RegionCrop {
  region_id: string;
  variant_id: string;
  /** Absolute path of the PNG. */
  path: string;
  width_px: number;
  height_px: number;
  /** The part of the variant image the crop shows: the region with its margin, clipped to the image. */
  shows: PixelRect;
}

export interface MissingCrop {
  region_id: string;
  variant_id: string;
  /** Why there is no crop, and what to do instead. */
  reason: string;
}

export interface RegionCrops {
  crops: RegionCrop[];
  missing: MissingCrop[];
}

// === CONSTANTS ===

/** Context around a region, as a share of its longer side. */
export const CROP_MARGIN_RATIO = 0.25;
/** A crop's longer side at most; a larger area is scaled down. */
export const CROP_MAX_SIDE_PX = 1024;
/** How long one call may spend making crops. The rest are reported missing and made on the next call. */
export const CROP_BUDGET_MS = 4000;

// What the work costs, in milliseconds per megapixel, to decide whether a crop still fits in the time left: it
// cannot be stopped once begun. Twice what an M3 MacBook Pro measured, so a slower machine is still inside it.
const DECODE_MS_PER_MEGAPIXEL = 50;
const CUT_AND_SCALE_MS_PER_MEGAPIXEL = 60;
const ENCODE_MS = 60;

const OUT_OF_TIME =
  "Not made within the time limit. Call get_feedback again to get it, or open the variant image at this region's rect.";

// === PUBLIC API ===

/** The region with its margin, clipped to the image and on whole pixels; undefined when none of it is in the image. */
export function cropAreaFor(
  region: PixelRect,
  image: { widthPx: number; heightPx: number },
): PixelRect | undefined {
  const marginPx = Math.max(region.width_px, region.height_px) * CROP_MARGIN_RATIO;
  const left = Math.max(0, Math.floor(region.x_px - marginPx));
  const top = Math.max(0, Math.floor(region.y_px - marginPx));
  const right = Math.min(image.widthPx, Math.ceil(region.x_px + region.width_px + marginPx));
  const bottom = Math.min(image.heightPx, Math.ceil(region.y_px + region.height_px + marginPx));
  const isRegionInImage =
    region.x_px < image.widthPx &&
    region.y_px < image.heightPx &&
    region.x_px + region.width_px > 0 &&
    region.y_px + region.height_px > 0;
  return isRegionInImage && right > left && bottom > top
    ? { x_px: left, y_px: top, width_px: right - left, height_px: bottom - top }
    : undefined;
}

/** The size a crop of this area is saved at: as it is, or scaled down to fit CROP_MAX_SIDE_PX. */
export function cropSizeFor(area: PixelRect): { widthPx: number; heightPx: number } {
  const scale = Math.min(1, CROP_MAX_SIDE_PX / Math.max(area.width_px, area.height_px));
  return {
    widthPx: Math.max(1, Math.round(area.width_px * scale)),
    heightPx: Math.max(1, Math.round(area.height_px * scale)),
  };
}

/**
 * A crop for every region of a judged round: the ones already on disk, plus any it can make within the time
 * budget. A region whose crop could not be made is in `missing` with the reason; it never throws for one image.
 */
export async function ensureRegionCrops(
  roundDirectory: string,
  judgments: JudgmentsRecord,
  variants: readonly VariantRecord[],
  budgetMs: number = CROP_BUDGET_MS,
): Promise<RegionCrops> {
  const run: CropRun = { deadlineMs: Date.now() + budgetMs, hasWorked: false, crops: [], missing: [] };
  for (const [variantId, regions] of groupByVariant(judgments.regions)) {
    const planned = planVariantCrops(roundDirectory, variantId, regions, variants);
    run.missing.push(...planned.missing);
    await makeVariantCrops(planned, run);
  }
  return { crops: run.crops, missing: run.missing };
}

// === MAKING ===

/** One call's progress: what it has so far, when it must stop, and whether it has done any work yet. */
interface CropRun extends RegionCrops {
  deadlineMs: number;
  hasWorked: boolean;
}

/** Makes the crops of one variant that are not on disk yet, decoding its image once and only if needed. */
async function makeVariantCrops(planned: VariantCropPlan, run: CropRun): Promise<void> {
  const source = lazily(() => decodeImage(planned.imagePath));
  try {
    for (const crop of planned.crops) {
      if (isCropOnDisk(crop)) {
        run.crops.push(crop);
        continue;
      }
      // The first crop of a call is always attempted, however large, so every call makes progress.
      const timeLeftMs = run.hasWorked ? run.deadlineMs - Date.now() : Number.POSITIVE_INFINITY;
      const problem = makeCrop(source, crop, planned.imageMegapixels, timeLeftMs);
      if (problem === undefined) {
        run.crops.push(crop);
      } else {
        run.missing.push({ region_id: crop.region_id, variant_id: crop.variant_id, reason: problem });
      }
      if (problem !== OUT_OF_TIME) {
        run.hasWorked = true;
        // The review page is served by this same process; let it answer between crops.
        await new Promise((resume) => setImmediate(resume));
      }
    }
  } finally {
    source.peek()?.free();
  }
}

// === PLANNING ===

interface VariantCropPlan {
  imagePath: string;
  imageMegapixels: number;
  /** What each crop will be, whether or not its file exists yet. */
  crops: RegionCrop[];
  missing: MissingCrop[];
}

/** Works out, without decoding anything, which crops one variant's regions get and which cannot have one. */
function planVariantCrops(
  roundDirectory: string,
  variantId: string,
  regions: readonly RegionRecord[],
  variants: readonly VariantRecord[],
): VariantCropPlan {
  const variant = variants.find((candidate) => candidate.id === variantId);
  const imagePath = variant ? join(roundDirectory, variant.image) : "";
  const imageSize = variant ? readImageSize(imagePath) : undefined;
  if (!imageSize) {
    const reason = variant
      ? `The image of variant ${variantId} could not be read. Check ${variant.image} in the round folder.`
      : `Variant ${variantId} is not in this round.`;
    return {
      imagePath,
      imageMegapixels: 0,
      crops: [],
      missing: regions.map((region) => missingCrop(region, reason)),
    };
  }
  const imageMegapixels = megapixels(imageSize.widthPx, imageSize.heightPx);
  const plan: VariantCropPlan = { imagePath, imageMegapixels, crops: [], missing: [] };
  const usedPaths = new Set<string>();
  for (const region of regions) {
    const area = cropAreaFor(region.rect, imageSize);
    const path = join(roundDirectory, SESSION_PATHS.crops, cropFileName(region));
    if (!area) {
      plan.missing.push(missingCrop(region, "The region lies outside the image."));
    } else if (usedPaths.has(path)) {
      const reason = `Another region on ${variantId} has the number ${region.number}. Open the variant image at this region's rect instead.`;
      plan.missing.push(missingCrop(region, reason));
    } else {
      usedPaths.add(path);
      const size = cropSizeFor(area);
      plan.crops.push({
        region_id: region.id,
        variant_id: region.variant_id,
        path,
        width_px: size.widthPx,
        height_px: size.heightPx,
        shows: area,
      });
    }
  }
  return plan;
}

// === PRIVATE HELPERS ===

type Photon = typeof import("@silvia-odwyer/photon-node");
type PhotonImage = InstanceType<Photon["PhotonImage"]>;

let loadedPhoton: Photon | undefined;

/** The image library, loaded on first use so a server that never makes a crop never pays for it. */
function photon(): Photon {
  loadedPhoton ??= createRequire(import.meta.url)("@silvia-odwyer/photon-node") as Photon;
  return loadedPhoton;
}

/**
 * Images that failed to decode, by path and file stamp. A failed decode leaves memory behind inside the library
 * that cannot be given back, so the same damaged file is tried once per server, not once per call.
 */
const undecodable = new Map<string, string>();

function decodeImage(path: string): PhotonImage {
  const stamp = fileStamp(path);
  if (undecodable.get(path) === stamp) {
    throw new Error("the image could not be decoded when it was last tried, and has not changed since");
  }
  try {
    return photon().PhotonImage.new_from_byteslice(readFileSync(path));
  } catch (error) {
    undecodable.set(path, stamp);
    throw error;
  }
}

function fileStamp(path: string): string {
  const { mtimeMs, size } = statSync(path);
  return `${mtimeMs}:${size}`;
}

/** Makes one crop's file. Returns why it could not, or undefined when the file is written. */
function makeCrop(
  source: { get(): PhotonImage; peek(): PhotonImage | undefined },
  crop: RegionCrop,
  imageMegapixels: number,
  timeLeftMs: number,
): string | undefined {
  const decodeMs = source.peek() ? 0 : imageMegapixels * DECODE_MS_PER_MEGAPIXEL;
  const areaMegapixels = megapixels(crop.shows.width_px, crop.shows.height_px);
  if (decodeMs + areaMegapixels * CUT_AND_SCALE_MS_PER_MEGAPIXEL + ENCODE_MS > timeLeftMs) {
    return OUT_OF_TIME;
  }
  try {
    writeCrop(source.get(), crop);
    return undefined;
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    return `The crop could not be made: ${cause}. Open the variant image at this region's rect instead.`;
  }
}

/** Cuts the area out of the image, scales it down if it is over the limit, and writes it as a PNG. */
function writeCrop(source: PhotonImage, crop: RegionCrop): void {
  const { crop: cutOut, resize, SamplingFilter } = photon();
  const { shows: area, path } = crop;
  const isWholeImage = area.width_px === source.get_width() && area.height_px === source.get_height();
  const isScaled = crop.width_px !== area.width_px || crop.height_px !== area.height_px;
  // Cutting copies the area, which for a whole 8192 px image is over a second; the image itself will do.
  const cut = isWholeImage
    ? source
    : cutOut(source, area.x_px, area.y_px, area.x_px + area.width_px, area.y_px + area.height_px);
  // A triangle filter when shrinking: within a few percent of Lanczos to look at, at about a third of the time.
  const sized = isScaled ? resize(cut, crop.width_px, crop.height_px, SamplingFilter.Triangle) : cut;
  try {
    mkdirSync(dirname(path), { recursive: true });
    // Through a temporary file and a rename, so a reader never sees half an image. The process ID keeps two
    // servers on one sessions root from writing the same temporary file.
    const temporaryPath = `${path}.${process.pid}.tmp`;
    writeFileSync(temporaryPath, sized.get_bytes());
    renameSync(temporaryPath, path);
  } finally {
    if (isScaled) {
      sized.free();
    }
    if (!isWholeImage) {
      cut.free();
    }
  }
}

/** Whether the crop's file is there and is a PNG of the size it should be; a damaged or stale file is remade. */
function isCropOnDisk(crop: RegionCrop): boolean {
  const size = readImageSize(crop.path);
  return size?.format === "png" && size.widthPx === crop.width_px && size.heightPx === crop.height_px;
}

function megapixels(widthPx: number, heightPx: number): number {
  return (widthPx * heightPx) / 1_000_000;
}

/** m03-v01.png: the region's label on the review page (M-03) and the variant it is on. */
function cropFileName(region: RegionRecord): string {
  return `m${String(region.number).padStart(2, "0")}-${region.variant_id}.png`;
}

function groupByVariant(regions: readonly RegionRecord[]): Map<string, RegionRecord[]> {
  const groups = new Map<string, RegionRecord[]>();
  for (const region of regions) {
    groups.set(region.variant_id, [...(groups.get(region.variant_id) ?? []), region]);
  }
  return groups;
}

function missingCrop(region: RegionRecord, reason: string): MissingCrop {
  return { region_id: region.id, variant_id: region.variant_id, reason };
}

/** Runs `make` the first time `get` is called; `peek` says what was made, if anything. */
function lazily<T>(make: () => T): { get(): T; peek(): T | undefined } {
  let made: { value: T } | undefined;
  return {
    get() {
      made ??= { value: make() };
      return made.value;
    },
    peek: () => made?.value,
  };
}
