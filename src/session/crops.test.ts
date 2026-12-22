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
const RED: Colour = [200, 30, 30];
const BLUE: Colour = [20, 40, 180];

/** An image whose left half is red and right half is blue, in the format asked for. */
function halvesImage(widthPx: number, heightPx: number, format: "png" | "jpeg" | "webp" = "png"): Uint8Array {
  const pixels = new Uint8Array(widthPx * heightPx * 4);
  for (let y = 0; y < heightPx; y += 1) {
    for (let x = 0; x < widthPx; x += 1) {
      pixels.set([...(x < widthPx / 2 ? RED : BLUE), 255], (y * widthPx + x) * 4);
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

/** The crop's size and the colour of one of its pixels. */
function readCrop(
  path: string,
  at: [number, number],
): { widthPx: number; heightPx: number; colour: number[] } {
  const image = photon.PhotonImage.new_from_byteslice(readFileSync(path));
  try {
    const offset = (at[1] * image.get_width() + at[0]) * 4;
    return {
      widthPx: image.get_width(),
      heightPx: image.get_height(),
      colour: [...image.get_raw_pixels().subarray(offset, offset + 3)],
    };
  } finally {
    image.free();
  }
}

const isNear = (colour: number[], expected: Colour) =>
  colour.every((channel, index) => Math.abs(channel - (expected[index] ?? 0)) <= 12);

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
  test("each region gets a PNG of what was marked, with its surroundings, tied to its region ID", async () => {
    const { round, variants } = roundWith({ "v01.png": halvesImage(400, 200) });
    // Entirely inside the blue half, but the margin reaches into the red half.
    const { crops, missing } = await ensureRegionCrops(
      round,
      judgmentsOf(region(3, "v01", [220, 60, 80, 40])),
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
        shows: { x_px: 200, y_px: 40, width_px: 120, height_px: 80 },
      },
    ]);
    const path = crops[0]?.path ?? "";
    expect(readCrop(path, [60, 40])).toEqual({ widthPx: 120, heightPx: 80, colour: BLUE });
    expect(readCrop(join(round, "crops", "m03-v01.png"), [0, 0]).colour).toEqual(BLUE);
    // One more pixel of margin to the left would be red: the crop starts exactly where the area says.
    const wider = await ensureRegionCrops(round, judgmentsOf(region(4, "v01", [180, 60, 80, 40])), variants);
    expect(readCrop(wider.crops[0]?.path ?? "", [0, 0]).colour).toEqual(RED);
  });

  test.each(["jpeg", "webp"] as const)("a %s variant is cropped too", async (format) => {
    const file = `v01.${format === "jpeg" ? "jpg" : "webp"}`;
    const { round, variants } = roundWith({ [file]: halvesImage(400, 200, format) });
    const { crops, missing } = await ensureRegionCrops(
      round,
      judgmentsOf(region(1, "v01", [20, 20, 60, 60]), region(2, "v01", [300, 100, 60, 60])),
      variants,
    );
    expect(missing).toEqual([]);
    expect(isNear(readCrop(crops[0]?.path ?? "", [30, 30]).colour, RED)).toBe(true);
    expect(isNear(readCrop(crops[1]?.path ?? "", [30, 30]).colour, BLUE)).toBe(true);
  });

  test("a region bigger than the limit is scaled down", async () => {
    const { round, variants } = roundWith({ "v01.png": halvesImage(2400, 1200) });
    const { crops } = await ensureRegionCrops(
      round,
      judgmentsOf(region(1, "v01", [0, 0, 2400, 1200])),
      variants,
    );
    expect(crops[0]).toMatchObject({ width_px: 1024, height_px: 512 });
    const crop = readCrop(crops[0]?.path ?? "", [100, 256]);
    expect([crop.widthPx, crop.heightPx]).toEqual([1024, 512]);
    expect(isNear(crop.colour, RED)).toBe(true);
    expect(isNear(readCrop(crops[0]?.path ?? "", [900, 256]).colour, BLUE)).toBe(true);
  });

  test("a crop already on disk is reused, and a deleted one is made again", async () => {
    const { round, variants } = roundWith({ "v01.png": halvesImage(400, 200) });
    const judgments = judgmentsOf(region(1, "v01", [20, 20, 60, 60]));
    const first = await ensureRegionCrops(round, judgments, variants);
    const path = first.crops[0]?.path ?? "";
    writeFileSync(path, "kept as it is");
    expect(await ensureRegionCrops(round, judgments, variants)).toEqual(first);
    expect(readFileSync(path, "utf8")).toBe("kept as it is");
    rmSync(join(round, "crops"), { recursive: true });
    expect(await ensureRegionCrops(round, judgments, variants)).toEqual(first);
    expect(readCrop(path, [10, 10]).colour).toEqual(RED);
  });

  test("an image that cannot be read costs only its own crops, and the reason says what to check", async () => {
    const { round, variants } = roundWith({
      "v01.png": halvesImage(400, 200),
      "v02.png": new TextEncoder().encode("not an image"),
    });
    // A header that reads as a PNG of the right size, with nothing decodable behind it.
    const damaged = halvesImage(400, 200).slice(0, 40);
    writeFileSync(join(round, "variants", "v03.png"), damaged);
    const third: VariantRecord = {
      ...(variants[0] as VariantRecord),
      id: "v03",
      number: 3,
      image: "variants/v03.png",
    };
    const { crops, missing } = await ensureRegionCrops(
      round,
      judgmentsOf(
        region(1, "v02", [0, 0, 50, 50]),
        region(2, "v01", [20, 20, 60, 60]),
        region(3, "v03", [0, 0, 50, 50]),
        region(4, "ghost", [0, 0, 50, 50]),
        region(5, "v01", [900, 20, 60, 60]),
      ),
      [...variants, third],
    );
    expect(crops.map((crop) => crop.region_id)).toEqual(["region-2"]);
    expect(Object.fromEntries(missing.map((entry) => [entry.region_id, entry.reason]))).toEqual({
      "region-1": expect.stringContaining("variants/v02.png"),
      "region-3": expect.stringContaining("could not be made"),
      "region-4": "Variant ghost is not in this round.",
      "region-5": "The region lies outside the image.",
    });
    expect(existsSync(join(round, "crops", "m03-v03.png"))).toBe(false);
  });

  test("with no time left nothing is made and the reason says to ask again; the next call makes them", async () => {
    const { round, variants } = roundWith({ "v01.png": halvesImage(400, 200) });
    const judgments = judgmentsOf(region(1, "v01", [20, 20, 60, 60]), region(2, "v01", [300, 20, 60, 60]));
    const outOfTime = await ensureRegionCrops(round, judgments, variants, 0);
    expect(outOfTime.crops).toEqual([]);
    expect(outOfTime.missing.map((entry) => entry.reason)).toEqual([
      expect.stringContaining("get_feedback again"),
      expect.stringContaining("get_feedback again"),
    ]);
    expect(existsSync(join(round, "crops"))).toBe(false);
    const next = await ensureRegionCrops(round, judgments, variants);
    expect(next.missing).toEqual([]);
    expect(next.crops).toHaveLength(2);
  });

  test("two regions that would share a file name: the second is reported, not overwritten", async () => {
    const { round, variants } = roundWith({ "v01.png": halvesImage(400, 200) });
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
    const poster = halvesImage(1080, 1350);
    const names = Array.from({ length: 12 }, (_, index) => `v${String(index + 1).padStart(2, "0")}`);
    const { round, variants } = roundWith(Object.fromEntries(names.map((name) => [`${name}.png`, poster])));
    const regions = Array.from({ length: 30 }, (_, index) =>
      region(index + 1, names[index % names.length] ?? "v01", [100 + index * 10, 200, 400, 300]),
    );
    const startedAtMs = Date.now();
    const { crops, missing } = await ensureRegionCrops(round, judgmentsOf(...regions), variants);
    const tookMs = Date.now() - startedAtMs;
    expect(missing).toEqual([]);
    expect(crops).toHaveLength(30);
    expect(statSync(crops[29]?.path ?? "").size).toBeGreaterThan(0);
    expect(tookMs).toBeLessThan(5000);
  });
});
