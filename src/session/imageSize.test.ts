import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { readImageSize } from "./imageSize.js";
import { DEMO_FIXTURE_DIRECTORY, solidPng } from "./testing.js";

const directory = mkdtempSync(join(tmpdir(), "selection-image-"));

function fileOf(name: string, bytes: Buffer): string {
  const path = join(directory, name);
  writeFileSync(path, bytes);
  return path;
}

/** A JPEG reduced to what the reader needs: SOI, an APP0 block to skip, then a baseline frame header. */
function jpegHeader(widthPx: number, heightPx: number): Buffer {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]);
  const frame = Buffer.from([
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    heightPx >> 8,
    heightPx & 0xff,
    widthPx >> 8,
    widthPx & 0xff,
    3,
  ]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, frame, Buffer.alloc(16)]);
}

function webpExtended(widthPx: number, heightPx: number): Buffer {
  const bytes = Buffer.alloc(30);
  bytes.write("RIFF", 0, "ascii");
  bytes.write("WEBP", 8, "ascii");
  bytes.write("VP8X", 12, "ascii");
  bytes.writeUIntLE(widthPx - 1, 24, 3);
  bytes.writeUIntLE(heightPx - 1, 27, 3);
  return bytes;
}

describe("reading an image's size", () => {
  test("a PNG", () => {
    expect(readImageSize(fileOf("a.png", solidPng(320, 200, [0, 0, 0])))).toEqual({
      format: "png",
      widthPx: 320,
      heightPx: 200,
    });
  });

  test("the fixture's variants are at the fixture brief's canvas size", () => {
    expect(readImageSize(join(DEMO_FIXTURE_DIRECTORY, "rounds/01/variants/v01.png"))).toMatchObject({
      widthPx: 640,
      heightPx: 400,
    });
  });

  test("a JPEG, skipping the blocks before its frame header", () => {
    expect(readImageSize(fileOf("a.jpg", jpegHeader(1080, 1920)))).toEqual({
      format: "jpeg",
      widthPx: 1080,
      heightPx: 1920,
    });
  });

  test("a JPEG with fill bytes before a marker and a marker that carries no length", () => {
    const padded = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xff, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xd0]),
      jpegHeader(800, 600).subarray(2),
    ]);
    expect(readImageSize(fileOf("padded.jpg", padded))).toEqual({
      format: "jpeg",
      widthPx: 800,
      heightPx: 600,
    });
  });

  test("a WebP with an extended header", () => {
    expect(readImageSize(fileOf("a.webp", webpExtended(1200, 630)))).toEqual({
      format: "webp",
      widthPx: 1200,
      heightPx: 630,
    });
  });

  test("anything else is undefined, not a guess", () => {
    expect(readImageSize(fileOf("a.txt", Buffer.from("not an image")))).toBeUndefined();
    expect(readImageSize(join(directory, "missing.png"))).toBeUndefined();
  });
});
