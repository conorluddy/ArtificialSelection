import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { validateSession } from "./readSession.js";
import { addReference } from "./references.js";
import { ensureSession } from "./sessionOperations.js";
import { contextFor, createTemporaryRoot } from "./testing.js";

const BRIEF = {
  title: "Poster",
  direction: "Bold.",
  required_copy: ["Hi"],
  canvas: { width_px: 640, height_px: 400 },
};
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

function setup() {
  const root = createTemporaryRoot();
  const context = contextFor(root);
  ensureSession(context, "poster", BRIEF);
  const sources = mkdtempSync(join(tmpdir(), "selection-refs-"));
  const image = (name: string, bytes = PNG) => {
    const path = join(sources, name);
    writeFileSync(path, bytes);
    return path;
  };
  const manifest = () =>
    JSON.parse(readFileSync(join(root, "selection/poster/references/references.json"), "utf8"));
  return { root, context, image, manifest, session: join(root, "selection/poster") };
}

describe("adding a reference", () => {
  test("files are copied, recorded with their role, hash and the person's note, and the session stays valid", () => {
    const { context, image, manifest, session } = setup();
    expect(
      addReference(context, "poster", { file: image("logo.png"), role: "fixed", note: "Do not redraw" }),
    ).toMatchObject({
      ok: true,
      value: { created: true, reference: { id: "logo", role: "fixed" } },
    });
    expect(
      addReference(context, "poster", {
        file: image("mood.png", Buffer.concat([PNG, Buffer.from("m")])),
        role: "guide",
      }).ok,
    ).toBe(true);
    expect(
      manifest().references.map((entry: { id: string; role: string }) => [entry.id, entry.role]),
    ).toEqual([
      ["logo", "fixed"],
      ["mood", "guide"],
    ]);
    expect(manifest().references[0]).toMatchObject({
      file: "logo.png",
      note: "Do not redraw",
      provenance: { kind: "file" },
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(manifest().references[1].note).toBeNull();
    expect(existsSync(join(session, "references/mood.png"))).toBe(true);
    expect(validateSession(session)).toEqual([]);
  });

  test("adding the same file twice is a no-op", () => {
    const { context, image, manifest } = setup();
    const logo = image("logo.png");
    addReference(context, "poster", { file: logo, role: "fixed" });
    expect(addReference(context, "poster", { file: logo, role: "fixed" })).toMatchObject({
      ok: true,
      value: { created: false, changed: false },
    });
    expect(manifest().references).toHaveLength(1);
  });

  test("adding the same file with the person's note stores their words verbatim, once", () => {
    const { context, image, manifest, session } = setup();
    const logo = image("logo.png");
    addReference(context, "poster", { file: logo, role: "fixed" });
    const words = "  Keep it   exactly like this, 'quoted' ";
    expect(addReference(context, "poster", { file: logo, role: "fixed", note: words })).toMatchObject({
      ok: true,
      value: { created: false, changed: true },
    });
    expect(manifest().references[0].note).toBe(words);
    expect(addReference(context, "poster", { file: logo, role: "fixed", note: words })).toMatchObject({
      ok: true,
      value: { changed: false },
    });
    expect(validateSession(session)).toEqual([]);
  });

  test("recording a note later keeps the role the reference was given", () => {
    const { context, image, manifest } = setup();
    const logo = image("logo.png");
    addReference(context, "poster", { file: logo, role: "fixed" });
    expect(addReference(context, "poster", { file: logo, note: "Theirs." })).toMatchObject({
      ok: true,
      value: { changed: true, reference: { role: "fixed", note: "Theirs." } },
    });
    expect(manifest().references[0].role).toBe("fixed");
  });

  test("a file with spaces or accents in its name is stored under a name the page can serve", () => {
    const { context, image, manifest, session } = setup();
    expect(addReference(context, "poster", { file: image("Mood board — été.PNG") }).ok).toBe(true);
    expect(manifest().references[0]).toMatchObject({
      id: "mood-board-ete",
      file: "mood-board-ete.PNG",
      role: "guide",
    });
    expect(validateSession(session)).toEqual([]);
  });

  test("a different file with the same name gets its own id and file name", () => {
    const { context, image, manifest } = setup();
    addReference(context, "poster", { file: image("logo.png"), role: "guide" });
    const other = mkdtempSync(join(tmpdir(), "selection-refs-other-"));
    const second = join(other, "logo.png");
    writeFileSync(second, Buffer.concat([PNG, Buffer.from("other")]));
    expect(addReference(context, "poster", { file: second, role: "guide" }).ok).toBe(true);
    expect(
      manifest().references.map((entry: { id: string; file: string }) => `${entry.id}:${entry.file}`),
    ).toEqual(["logo:logo.png", "logo-2:logo-2.png"]);
  });

  test.each([
    [
      "no session",
      (r: ReturnType<typeof setup>) =>
        addReference(r.context, "nope", { file: r.image("a.png"), role: "guide" }),
      "STUDIO_BRIEF_MISSING",
    ],
    [
      "a missing file",
      (r: ReturnType<typeof setup>) =>
        addReference(r.context, "poster", { file: "/no/such.png", role: "guide" }),
      "STUDIO_REFERENCE_SOURCE_MISSING",
    ],
  ])("%s is an actionable error", (_name, run, code) => {
    expect(run(setup())).toMatchObject({ ok: false, error: { code, retryable: false } });
  });
});
