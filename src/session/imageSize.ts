import { closeSync, openSync, readSync } from "node:fs";

// Reads an image's pixel size from its header, so a variant can be checked against the brief's canvas without an
// image library. Covers the three formats a variant may use: PNG, JPEG and WebP.

// === TYPES ===

export interface ImageSize {
  format: "png" | "jpeg" | "webp";
  widthPx: number;
  heightPx: number;
}

/** JPEG stores its size in a frame header that can sit after large metadata blocks; this is how far we look. */
const HEADER_BYTES = 512 * 1024;

// === PUBLIC API ===

/** The image's format and size, or undefined when the file is not a PNG, JPEG or WebP we can read. */
export function readImageSize(path: string): ImageSize | undefined {
  const header = readHeader(path);
  return header ? (pngSize(header) ?? webpSize(header) ?? jpegSize(header)) : undefined;
}

// === PRIVATE HELPERS ===

function readHeader(path: string): Buffer | undefined {
  try {
    const descriptor = openSync(path, "r");
    try {
      const buffer = Buffer.alloc(HEADER_BYTES);
      return buffer.subarray(0, readSync(descriptor, buffer, 0, HEADER_BYTES, 0));
    } finally {
      closeSync(descriptor);
    }
  } catch {
    return undefined;
  }
}

function pngSize(bytes: Buffer): ImageSize | undefined {
  const isPng =
    bytes.length >= 24 && bytes.readUInt32BE(0) === 0x89504e47 && bytes.toString("ascii", 12, 16) === "IHDR";
  return isPng
    ? { format: "png", widthPx: bytes.readUInt32BE(16), heightPx: bytes.readUInt32BE(20) }
    : undefined;
}

function webpSize(bytes: Buffer): ImageSize | undefined {
  if (
    bytes.length < 30 ||
    bytes.toString("ascii", 0, 4) !== "RIFF" ||
    bytes.toString("ascii", 8, 12) !== "WEBP"
  ) {
    return undefined;
  }
  const chunk = bytes.toString("ascii", 12, 16);
  if (chunk === "VP8X") {
    return { format: "webp", widthPx: bytes.readUIntLE(24, 3) + 1, heightPx: bytes.readUIntLE(27, 3) + 1 };
  }
  if (chunk === "VP8L") {
    const bits = bytes.readUInt32LE(21);
    return { format: "webp", widthPx: (bits & 0x3fff) + 1, heightPx: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8 ") {
    return {
      format: "webp",
      widthPx: bytes.readUInt16LE(26) & 0x3fff,
      heightPx: bytes.readUInt16LE(28) & 0x3fff,
    };
  }
  return undefined;
}

function jpegSize(bytes: Buffer): ImageSize | undefined {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return undefined;
  }
  let offset = 2;
  while (offset + 9 < bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1] ?? 0;
    // 0xFF may be repeated as padding before a marker, and restart or start markers carry no length.
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      offset += 2;
      continue;
    }
    // Start-of-frame markers carry the size; C4, C8 and CC share the range but are tables, not frames.
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      return {
        format: "jpeg",
        widthPx: bytes.readUInt16BE(offset + 7),
        heightPx: bytes.readUInt16BE(offset + 5),
      };
    }
    offset += 2 + bytes.readUInt16BE(offset + 2);
  }
  return undefined;
}
