import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { CROP_MAX_SIDE_PX, cropAreaFor, cropSizeFor, ensureRegionCrops } from "./crops.js";
import type { JudgmentsRecord, RegionRecord, VariantRecord } from "./records.js";
import { createTemporaryRoot } from "./testing.js";

const photon = createRequire(import.meta.url)(
  "@silvia-odwyer/photon-node",
) as typeof import("@silvia-odwyer/photon-node");

const AT = "2026-12-02T10:00:00.000Z";
type Colour = [number, number, number];

/** The colour the test image has at a position: every pixel says where it is, so a crop cut from the wrong place shows. */
function colourAt(xPx: number, yPx: number): Colour {
  return [xPx % 256, yPx % 256, ((xPx >> 8) << 4) | (yPx >> 8)];
}

/** An image in which each pixel's colour encodes its position, in the format asked for. */
function positionImage(
  widthPx: number,
  heightPx: number,
  format: "png" | "jpeg" | "webp" = "png",
): Uint8Array {
  const pixels = new Uint8Array(widthPx * heightPx * 4);
  for (let y = 0; y < heightPx; y += 1) {
    for (let x = 0; x < widthPx; x += 1) {
      pixels.set([...colourAt(x, y), 255], (y * widthPx + x) * 4);
    }
  }
  const image = new photon.PhotonImage(pixels, widthPx, heightPx);
  try {
    return format === "png"
      ? image.get_bytes()
      : format === "jpeg"
        ? image.get_bytes_jpeg(95)
        : image.get_bytes_webp();
  } finally {
    image.free();
  }
}

/** A round folder holding the given variant images, with its variant records. */
function roundWith(images: Record<string, Uint8Array>): { round: string; variants: VariantRecord[] } {
  const round = join(createTemporaryRoot(), "selection", "demo", "rounds", "01");
  mkdirSync(join(round, "variants"), { recursive: true });
  const variants = Object.entries(images).map(([file, bytes], index): VariantRecord => {
    writeFileSync(join(round, "variants", file), bytes);
    return {
      schema_version: "1.1.0",
      id: file.replace(/\.\w+$/, ""),
      number: index + 1,
      image: `variants/${file}`,
      tool: "test",
      settings: {},
      seed: null,
      responds_to: [],
      created_at: AT,
    };
  });
  return { round, variants };
}

function region(number: number, variantId: string, rect: [number, number, number, number]): RegionRecord {
  const [x_px, y_px, width_px, height_px] = rect;
  return {
    id: `region-${number}`,
    variant_id: variantId,
    number,
    rect: { x_px, y_px, width_px, height_px },
    element_label: null,
    created_at: AT,
  };
}

function judgmentsOf(...regions: RegionRecord[]): JudgmentsRecord {
  return { schema_version: "1.1.0", round: 1, locked: true, regions, judgments: [] };
}

/** A crop file's size and the colours of the pixels asked for. */
function readCrop(
  path: string,
  ...at: [number, number][]
): { widthPx: number; heightPx: number; colours: number[][] } {
  const image = photon.PhotonImage.new_from_byteslice(readFileSync(path));
  try {
    const pixels = image.get_raw_pixels();
    const widthPx = image.get_width();
    return {
      widthPx,
      heightPx: image.get_height(),
      colours: at.map(([x, y]) => [...pixels.subarray((y * widthPx + x) * 4, (y * widthPx + x) * 4 + 3)]),
    };
  } finally {
    image.free();
  }
}

const isNear = (colour: number[] | undefined, expected: Colour, tolerance: number) =>
  colour?.every((channel, index) => Math.abs(channel - (expected[index] ?? 0)) <= tolerance) === true;

describe("the area a crop shows", () => {
  const image = { widthPx: 1000, heightPx: 800 };

  test("is the region plus a quarter of its longer side on every edge", () => {
    expect(cropAreaFor({ x_px: 400, y_px: 300, width_px: 200, height_px: 100 }, image)).toEqual({
      x_px: 350,
      y_px: 250,
      width_px: 300,
      height_px: 200,
    });
  });

  test("is clipped to the image", () => {
    expect(cropAreaFor({ x_px: 10, y_px: 700, width_px: 200, height_px: 100 }, image)).toEqual({
      x_px: 0,
      y_px: 650,
      width_px: 260,
      height_px: 150,
    });
  });

  test("lands on whole pixels when the region does not", () => {
    expect(cropAreaFor({ x_px: 100.4, y_px: 100.6, width_px: 10.2, height_px: 10 }, image)).toEqual({
      x_px: 97,
      y_px: 98,
      width_px: 17,
      height_px: 16,
    });
  });

  test("is nothing for a region outside the image", () => {
    expect(cropAreaFor({ x_px: 1200, y_px: 10, width_px: 50, height_px: 50 }, image)).toBeUndefined();
  });
});

describe("the size a crop is saved at", () => {
  test("is the area's own size when it fits", () => {
    expect(cropSizeFor({ x_px: 0, y_px: 0, width_px: 640, height_px: 400 })).toEqual({
      widthPx: 640,
      heightPx: 400,
    });
  });

  test("is scaled down to the limit on its longer side, keeping its shape", () => {
    expect(cropSizeFor({ x_px: 0, y_px: 0, width_px: 4096, height_px: 2048 })).toEqual({
      widthPx: CROP_MAX_SIDE_PX,
      heightPx: CROP_MAX_SIDE_PX / 2,
    });
  });
});

describe("making the crops of a judged round", () => {
  test("each region gets a PNG of exactly the area it should show, tied to its region ID", async () => {
    const { round, variants } = roundWith({ "v01.png": positionImage(400, 300) });
    const { crops, missing } = await ensureRegionCrops(
      round,
      judgmentsOf(region(3, "v01", [220, 90, 80, 40])),
      variants,
    );
    expect(missing).toEqual([]);
    expect(crops).toEqual([
      {
        region_id: "region-3",
        variant_id: "v01",
        path: join(round, "crops", "m03-v01.png"),
        width_px: 120,
        height_px: 80,
        shows: { x_px: 200, y_px: 70, width_px: 120, height_px: 80 },
      },
    ]);
    // Each corner of the crop is the pixel of the variant at that corner of the area: no offset on either axis.
    expect(readCrop(crops[0]?.path ?? "", [0, 0], [119, 0], [0, 79], [119, 79])).toEqual({
      widthPx: 120,
      heightPx: 80,
      colours: [colourAt(200, 70), colourAt(319, 70), colourAt(200, 149), colourAt(319, 149)],
    });
  });

  test("a region at the edge is clipped, and one covering the whole image is the image", async () => {
    const { round, variants } = roundWith({ "v01.png": positionImage(300, 200) });
    const { crops } = await ensureRegionCrops(
      round,
      judgmentsOf(region(1, "v01", [260, 170, 40, 30]), region(2, "v01", [0, 0, 300, 200])),
      variants,
    );
    expect(crops.map((crop) => crop.shows)).toEqual([
      { x_px: 250, y_px: 160, width_px: 50, height_px: 40 },
      { x_px: 0, y_px: 0, width_px: 300, height_px: 200 },
    ]);
    expect(readCrop(crops[0]?.path ?? "", [0, 0], [49, 39]).colours).toEqual([
      colourAt(250, 160),
      colourAt(299, 199),
    ]);
    expect(readCrop(crops[1]?.path ?? "", [0, 0], [299, 199]).colours).toEqual([
      colourAt(0, 0),
      colourAt(299, 199),
    ]);
  });

  test.each(["jpeg", "webp"] as const)("a %s variant is cropped too", async (format) => {
    const file = `v01.${format === "jpeg" ? "jpg" : "webp"}`;
    const { round, variants } = roundWith({ [file]: positionImage(240, 200, format) });
    const { crops, missing } = await ensureRegionCrops(
      round,
      judgmentsOf(region(1, "v01", [40, 20, 60, 60]), region(2, "v01", [150, 120, 60, 60])),
      variants,
    );
    expect(missing).toEqual([]);
    expect(crops.map((crop) => crop.shows)).toEqual([
      { x_px: 25, y_px: 5, width_px: 90, height_px: 90 },
      { x_px: 135, y_px: 105, width_px: 90, height_px: 90 },
    ]);
    // Lossy formats: near the colour at that position, and far from the colour a few pixels away on either axis.
    const [first] = readCrop(crops[0]?.path ?? "", [45, 45]).colours;
    const [second] = readCrop(crops[1]?.path ?? "", [45, 45]).colours;
    expect(isNear(first, colourAt(70, 50), 10)).toBe(true);
    expect(isNear(second, colourAt(180, 150), 10)).toBe(true);
    expect(isNear(first, colourAt(100, 50), 10)).toBe(false);
    expect(isNear(first, colourAt(70, 80), 10)).toBe(false);
  });

  test("a region bigger than the limit is scaled down", async () => {
    const { round, variants } = roundWith({ "v01.png": positionImage(2400, 1200) });
    const { crops } = await ensureRegionCrops(
      round,
      judgmentsOf(region(1, "v01", [0, 0, 2400, 1200])),
      variants,
    );
    expect(crops[0]).toMatchObject({ width_px: 1024, height_px: 512 });
    const crop = readCrop(crops[0]?.path ?? "", [512, 256], [128, 384]);
    expect([crop.widthPx, crop.heightPx]).toEqual([1024, 512]);
    // The middle of the crop is the middle of the image, and a point a quarter across is a quarter across.
    expect(isNear(crop.colours[0], colourAt(1200, 600), 8)).toBe(true);
    expect(isNear(crop.colours[1], colourAt(300, 900), 8)).toBe(true);
  });

  test("a crop already on disk is reused; a deleted or damaged one is made again", async () => {
    const { round, variants } = roundWith({ "v01.png": positionImage(400, 200) });
    const judgments = judgmentsOf(region(1, "v01", [20, 20, 60, 60]));
    const first = await ensureRegionCrops(round, judgments, variants);
    const path = first.crops[0]?.path ?? "";
    const made = readFileSync(path);
    const writtenAtMs = statSync(path).mtimeMs;
    expect(await ensureRegionCrops(round, judgments, variants)).toEqual(first);
    expect(statSync(path).mtimeMs).toBe(writtenAtMs);

    for (const damage of [
      () => writeFileSync(path, ""),
      () => writeFileSync(path, made.subarray(0, 12)),
      () => rmSync(path),
    ]) {
      damage();
      expect(await ensureRegionCrops(round, judgments, variants)).toEqual(first);
      expect(readFileSync(path).equals(made)).toBe(true);
    }
    // A PNG of the wrong size is not this region's crop either.
    writeFileSync(path, positionImage(10, 10));
    await ensureRegionCrops(round, judgments, variants);
    expect(readFileSync(path).equals(made)).toBe(true);
  });

  test("an image that cannot be read costs only its own crops, and the reason says what to check", async () => {
    const { round, variants } = roundWith({
      "v01.png": positionImage(400, 200),
      "v02.png": new TextEncoder().encode("not an image"),
    });
    // A header that reads as a PNG of the right size, with nothing decodable behind it.
    writeFileSync(join(round, "variants", "v03.png"), positionImage(400, 200).slice(0, 40));
    const third: VariantRecord = {
      ...(variants[0] as VariantRecord),
      id: "v03",
      number: 3,
      image: "variants/v03.png",
    };
    const judgments = judgmentsOf(
      region(1, "v02", [0, 0, 50, 50]),
      region(2, "v01", [20, 20, 60, 60]),
      region(3, "v03", [0, 0, 50, 50]),
      region(4, "ghost", [0, 0, 50, 50]),
      region(5, "v01", [900, 20, 60, 60]),
    );
    const { crops, missing } = await ensureRegionCrops(round, judgments, [...variants, third]);
    expect(crops.map((crop) => crop.region_id)).toEqual(["region-2"]);
    expect(Object.fromEntries(missing.map((entry) => [entry.region_id, entry.reason]))).toEqual({
      "region-1": expect.stringContaining("variants/v02.png"),
      "region-3": expect.stringContaining("could not be made"),
      "region-4": "Variant ghost is not in this round.",
      "region-5": "The region lies outside the image.",
    });
    expect(existsSync(join(round, "crops", "m03-v03.png"))).toBe(false);

    // The damaged image is not decoded again while it stays as it is; a repaired one is.
    const again = await ensureRegionCrops(round, judgments, [...variants, third]);
    expect(again.missing.find((entry) => entry.region_id === "region-3")?.reason).toContain(
      "has not changed since",
    );
    writeFileSync(join(round, "variants", "v03.png"), positionImage(400, 200));
    const repaired = await ensureRegionCrops(round, judgments, [...variants, third]);
    expect(repaired.crops.map((crop) => crop.region_id)).toEqual(["region-2", "region-3"]);
  });

  test("with no time left one crop is still made, the rest say to ask again, and the next call makes them", async () => {
    const { round, variants } = roundWith({
      "v01.png": positionImage(400, 200),
      "v02.png": positionImage(400, 200),
    });
    const judgments = judgmentsOf(
      region(1, "v01", [20, 20, 60, 60]),
      region(2, "v01", [300, 20, 60, 60]),
      region(3, "v02", [20, 20, 60, 60]),
    );
    const outOfTime = await ensureRegionCrops(round, judgments, variants, 0);
    expect(outOfTime.crops.map((crop) => crop.region_id)).toEqual(["region-1"]);
    expect(outOfTime.missing.map((entry) => [entry.region_id, entry.reason])).toEqual([
      ["region-2", expect.stringContaining("get_feedback again")],
      ["region-3", expect.stringContaining("get_feedback again")],
    ]);
    const next = await ensureRegionCrops(round, judgments, variants);
    expect(next.missing).toEqual([]);
    expect(next.crops.map((crop) => crop.region_id)).toEqual(["region-1", "region-2", "region-3"]);
  });

  test("a crop that would not fit in the time left is not started", async () => {
    const { round, variants } = roundWith({
      "v01.png": positionImage(400, 200),
      "v02.png": positionImage(3000, 3000),
    });
    // After the first crop about a second is left: enough for a small crop, not for decoding nine megapixels.
    const { crops, missing } = await ensureRegionCrops(
      round,
      judgmentsOf(
        region(1, "v01", [20, 20, 60, 60]),
        region(2, "v02", [0, 0, 3000, 3000]),
        region(3, "v01", [300, 20, 60, 60]),
      ),
      variants,
      300,
    );
    expect(crops.map((crop) => crop.region_id).sort()).toEqual(["region-1", "region-3"]);
    expect(missing.map((entry) => entry.region_id)).toEqual(["region-2"]);
  });

  test("two regions that would share a file name: the second is reported, not overwritten", async () => {
    const { round, variants } = roundWith({ "v01.png": positionImage(400, 200) });
    const { crops, missing } = await ensureRegionCrops(
      round,
      judgmentsOf(region(1, "v01", [20, 20, 60, 60]), { ...region(1, "v01", [300, 20, 60, 60]), id: "twin" }),
      variants,
    );
    expect(crops.map((crop) => crop.region_id)).toEqual(["region-1"]);
    expect(missing).toEqual([
      { region_id: "twin", variant_id: "v01", reason: expect.stringContaining("has the number 1") },
    ]);
  });

  test("a round of 12 poster-sized variants and 30 regions is cropped well inside five seconds", async () => {
    const poster = positionImage(1080, 1350);
    const names = Array.from({ length: 12 }, (_, index) => `v${String(index + 1).padStart(2, "0")}`);
    const { round, variants } = roundWith(Object.fromEntries(names.map((name) => [`${name}.png`, poster])));
    const regions = Array.from({ length: 30 }, (_, index) =>
      region(index + 1, names[index % names.length] ?? "v01", [100 + index * 10, 200, 400, 300]),
    );
    const startedAtMs = Date.now();
    const { crops, missing } = await ensureRegionCrops(round, judgmentsOf(...regions), variants);
    expect(missing).toEqual([]);
    expect(crops).toHaveLength(30);
    expect(Date.now() - startedAtMs).toBeLessThan(5000);
  });
});
