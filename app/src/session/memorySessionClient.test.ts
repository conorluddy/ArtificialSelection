import { ATTACHMENT_FILE_PATTERN, MAX_ATTACHMENT_BYTES } from "@session/contract";
import { describe, expect, test } from "vitest";
import { createMemorySessionClient } from "./memorySessionClient";
import { pngFile, readDemoSession, unwrap } from "./testing";

// Round 02 of the demo session is ready; round 01 is judged.

const png = pngFile;

describe("attaching an image without a server", () => {
  test("an image is named by its content and comes back with its size", async () => {
    const client = createMemorySessionClient([readDemoSession()]);
    const stored = unwrap(await client.putAttachment("demo", "02", png()));
    expect(stored.file).toMatch(ATTACHMENT_FILE_PATTERN);
    expect(stored).toMatchObject({ width_px: 40, height_px: 20 });
    // Kept for the tab as an object URL; an image this client never took has the address a server would give it.
    expect(client.attachmentImageUrl("demo", "02", stored.file)).toMatch(/^blob:/);
    expect(client.attachmentImageUrl("demo", "01", stored.file)).toBe(
      `/__selection/sessions/demo/rounds/01/attachments/${stored.file}`,
    );
  });

  test("the same image twice is one file, and another image is another", async () => {
    const client = createMemorySessionClient([readDemoSession()]);
    const first = unwrap(await client.putAttachment("demo", "02", png()));
    const again = unwrap(await client.putAttachment("demo", "02", png()));
    const other = unwrap(await client.putAttachment("demo", "02", png([10, 10, 200])));
    expect(again.file).toBe(first.file);
    expect(other.file).not.toBe(first.file);
  });

  test("a file that is not a PNG, JPEG or WebP is refused", async () => {
    const client = createMemorySessionClient([readDemoSession()]);
    const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>'], { type: "image/svg+xml" });
    const refused = await client.putAttachment("demo", "02", svg);
    expect(refused).toMatchObject({ ok: false, error: { code: "invalid-input" } });
  });

  test("an image over the size limit is refused", async () => {
    const client = createMemorySessionClient([readDemoSession()]);
    const large = new Blob([png(), new Uint8Array(MAX_ATTACHMENT_BYTES)]);
    const refused = await client.putAttachment("demo", "02", large);
    expect(refused).toMatchObject({ ok: false, error: { code: "invalid-input" } });
  });

  test("a judged round takes no image", async () => {
    const client = createMemorySessionClient([readDemoSession()]);
    expect(await client.putAttachment("demo", "01", png())).toMatchObject({
      ok: false,
      error: { code: "locked" },
    });
  });

  test("a round that does not exist is not found", async () => {
    const client = createMemorySessionClient([readDemoSession()]);
    expect(await client.putAttachment("demo", "09", png())).toMatchObject({
      ok: false,
      error: { code: "not-found" },
    });
  });
});
