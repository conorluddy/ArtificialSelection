import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { deflateSync } from "node:zlib";
import type { StudioContext } from "./sessionOperations.js";

// Test helpers for anything that works on a session folder: temporary roots, the demo fixture, and real PNGs.

export const DEMO_FIXTURE_DIRECTORY = resolve(import.meta.dirname, "../../fixtures/demo-session");

/** An empty temporary sessions root. */
export function createTemporaryRoot(): string {
  return mkdtempSync(join(tmpdir(), "selection-test-"));
}

/** A temporary root holding a copy of the demo fixture at selection/<id>; returns the root and the session folder. */
export function rootWithDemoSession(id = "demo"): { root: string; session: string } {
  const root = createTemporaryRoot();
  const session = join(root, "selection", id);
  cpSync(DEMO_FIXTURE_DIRECTORY, session, { recursive: true });
  return { root, session };
}

export function contextFor(root: string, at = "2026-12-02T09:00:00.000Z"): StudioContext {
  return { rootDirectory: root, now: () => new Date(at) };
}

/** Rewrites one JSON file in place. */
export function editJson(path: string, change: (document: Record<string, unknown>) => void): void {
  const document = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  change(document);
  writeFileSync(path, JSON.stringify(document));
}

/** A valid RGB PNG of one colour: signature, IHDR, one zlib IDAT of filter-0 rows, IEND. */
export function solidPng(
  widthPx: number,
  heightPx: number,
  [red, green, blue]: [number, number, number],
): Buffer {
  const row = Buffer.alloc(1 + widthPx * 3);
  for (let x = 0; x < widthPx; x += 1) {
    row.set([red, green, blue], 1 + x * 3);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(widthPx, 0);
  header.writeUInt32BE(heightPx, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: heightPx }, () => row)))),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
}

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}
