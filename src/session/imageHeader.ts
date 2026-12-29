// Reads an image's format and pixel size from the first bytes of the file, without an image library. Covers the
// three formats a variant or an attachment may use: PNG, JPEG and WebP. Nothing here touches the disk, so the
// review page can use it too.

// === TYPES ===

export interface ImageSize {
  format: "png" | "jpeg" | "webp";
  widthPx: number;
  heightPx: number;
}

/** JPEG stores its size in a frame header that can sit after large metadata blocks; this is how far to look. */
export const IMAGE_HEADER_BYTES = 512 * 1024;

// === PUBLIC API ===

/** The format and size of the image these bytes begin, or undefined when they are not a PNG, JPEG or WebP. */
export function readImageHeader(bytes: Uint8Array): ImageSize | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return pngSize(view) ?? webpSize(view) ?? jpegSize(view);
}

// === PRIVATE HELPERS ===

function ascii(view: DataView, start: number, end: number): string {
  let text = "";
  for (let offset = start; offset < end; offset += 1) {
    text += String.fromCharCode(view.getUint8(offset));
  }
  return text;
}

function pngSize(view: DataView): ImageSize | undefined {
  const isPng = view.byteLength >= 24 && view.getUint32(0) === 0x89504e47 && ascii(view, 12, 16) === "IHDR";
  return isPng ? { format: "png", widthPx: view.getUint32(16), heightPx: view.getUint32(20) } : undefined;
}

function webpSize(view: DataView): ImageSize | undefined {
  if (view.byteLength < 30 || ascii(view, 0, 4) !== "RIFF" || ascii(view, 8, 12) !== "WEBP") {
    return undefined;
  }
  const chunk = ascii(view, 12, 16);
  if (chunk === "VP8X") {
    return { format: "webp", widthPx: uint24LE(view, 24) + 1, heightPx: uint24LE(view, 27) + 1 };
  }
  if (chunk === "VP8L") {
    const bits = view.getUint32(21, true);
    return { format: "webp", widthPx: (bits & 0x3fff) + 1, heightPx: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8 ") {
    return {
      format: "webp",
      widthPx: view.getUint16(26, true) & 0x3fff,
      heightPx: view.getUint16(28, true) & 0x3fff,
    };
  }
  return undefined;
}

function uint24LE(view: DataView, offset: number): number {
  return view.getUint16(offset, true) | (view.getUint8(offset + 2) << 16);
}

function jpegSize(view: DataView): ImageSize | undefined {
  if (view.byteLength < 4 || view.getUint8(0) !== 0xff || view.getUint8(1) !== 0xd8) {
    return undefined;
  }
  let offset = 2;
  while (offset + 9 < view.byteLength && view.getUint8(offset) === 0xff) {
    const marker = view.getUint8(offset + 1);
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
      return { format: "jpeg", widthPx: view.getUint16(offset + 7), heightPx: view.getUint16(offset + 5) };
    }
    offset += 2 + view.getUint16(offset + 2);
  }
  return undefined;
}
