import { closeSync, openSync, readSync } from "node:fs";
import { IMAGE_HEADER_BYTES, type ImageSize, readImageHeader } from "./imageHeader.js";

// Reads an image file's pixel size from its header, so a variant can be checked against the brief's canvas
// without an image library. The formats and the parsing are in imageHeader.ts.

export type { ImageSize };

// === PUBLIC API ===

/** The image's format and size, or undefined when the file is not a PNG, JPEG or WebP we can read. */
export function readImageSize(path: string): ImageSize | undefined {
  const header = readHeader(path);
  return header ? readImageHeader(header) : undefined;
}

// === PRIVATE HELPERS ===

function readHeader(path: string): Buffer | undefined {
  try {
    const descriptor = openSync(path, "r");
    try {
      const buffer = Buffer.alloc(IMAGE_HEADER_BYTES);
      return buffer.subarray(0, readSync(descriptor, buffer, 0, IMAGE_HEADER_BYTES, 0));
    } finally {
      closeSync(descriptor);
    }
  } catch {
    return undefined;
  }
}
