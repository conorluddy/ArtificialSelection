import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { validateSession } from "./readSession.js";
import { addPageReference, addReference, addVariantReference, editReference } from "./references.js";
import { ensureSession } from "./sessionOperations.js";
import { contextFor, createTemporaryRoot, rootWithDemoSession, solidPng } from "./testing.js";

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

describe("the same content is one reference, however it arrives", () => {
  test("the same image from another path is not added again", () => {
    const { context, image, manifest } = setup();
    addReference(context, "poster", { file: image("logo.png"), role: "fixed" });
    expect(addReference(context, "poster", { file: image("copy-of-logo.png") })).toMatchObject({
      ok: true,
      value: { created: false, reference: { id: "logo", role: "fixed" } },
    });
    expect(manifest().references).toHaveLength(1);
  });

  test("a path that is a variant's image is recorded as that variant, of whichever session it is", () => {
    const { root } = rootWithDemoSession("earlier");
    const context = contextFor(root);
    ensureSession(context, "poster", BRIEF);
    const variant = join(root, "selection/earlier/rounds/01/variants/v02.png");
    expect(
      addReference(context, "poster", { file: variant, note: "This one, for the labels" }),
    ).toMatchObject({
      ok: true,
      value: {
        created: true,
        reference: {
          id: "r01-v02",
          file: "r01-v02.png",
          provenance: { kind: "variant", session: "earlier", round: 1, variant_id: "v02" },
        },
      },
    });
    expect(validateSession(join(root, "selection/poster"))).toEqual([]);
  });

  test("an image in a variants folder that no variant record names is a plain file", () => {
    const { root } = rootWithDemoSession("earlier");
    const context = contextFor(root);
    ensureSession(context, "poster", BRIEF);
    const stray = join(root, "selection/earlier/rounds/01/variants/sketch.png");
    writeFileSync(stray, solidPng(8, 8, [1, 2, 3]));
    expect(addReference(context, "poster", { file: stray })).toMatchObject({
      ok: true,
      value: { reference: { id: "sketch", provenance: { kind: "file" } } },
    });
  });
});

describe("adding a reference on the review page", () => {
  const image = solidPng(40, 30, [200, 40, 40]);

  test("the bytes are stored as a guide the person chose, with the browser's name for them", () => {
    const { context, manifest, session } = setup();
    const added = addPageReference(context, "poster", image, "Mood board.png");
    expect(added).toMatchObject({
      ok: true,
      value: {
        created: true,
        reference: {
          id: "mood-board",
          file: "mood-board.png",
          role: "guide",
          note: null,
          provenance: { kind: "page", file_name: "Mood board.png" },
          set_on_page: ["role"],
        },
      },
    });
    expect(readFileSync(join(session, "references/mood-board.png"))).toEqual(image);
    expect(manifest().schema_version).toBe("1.5.0");
    expect(validateSession(session)).toEqual([]);
  });

  test("a pasted image has no name and is called pasted", () => {
    const { context } = setup();
    expect(addPageReference(context, "poster", image, null)).toMatchObject({
      ok: true,
      value: { reference: { id: "pasted", provenance: { kind: "page", file_name: null } } },
    });
  });

  test("the same image twice stores one, and returns the existing one even when it is retired", () => {
    const { context, manifest } = setup();
    addPageReference(context, "poster", image, "a.png");
    editReference(context, "poster", "a", { role: "guide", note: null, retired: true });
    const again = addPageReference(context, "poster", image, "b.png");
    expect(again).toMatchObject({ ok: true, value: { created: false, reference: { id: "a" } } });
    expect(again.ok && again.value.reference.retired_at).toBeTruthy();
    expect(manifest().references).toHaveLength(1);
  });

  test.each([
    ["a PDF", Buffer.from("%PDF-1.7 not an image"), "STUDIO_REFERENCE_FORMAT"],
    ["an SVG", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), "STUDIO_REFERENCE_FORMAT"],
    [
      "an image over 10 MB",
      Buffer.concat([image, Buffer.alloc(10 * 1024 * 1024)]),
      "STUDIO_REFERENCE_TOO_LARGE",
    ],
  ])("%s is refused with the reason and the folder is unchanged", (_what, bytes, code) => {
    const { context, session } = setup();
    const refused = addPageReference(context, "poster", bytes, "file");
    expect(refused).toMatchObject({ ok: false, error: { code } });
    expect(existsSync(join(session, "references"))).toBe(false);
  });
});

describe("the person's edits from the review page", () => {
  const later = (root: string) => contextFor(root, "2026-12-03T10:00:00.000Z");

  test("a note is stored as typed and an emptied one is no note", () => {
    const { root, context, image, manifest } = setup();
    addReference(context, "poster", { file: image("logo.png") });
    const words = "  the type from this,\nnot the colour ";
    expect(
      editReference(later(root), "poster", "logo", { role: "guide", note: words, retired: false }),
    ).toMatchObject({
      ok: true,
      value: {
        changed: true,
        reference: { note: words, changed_at: "2026-12-03T10:00:00.000Z", set_on_page: ["note"] },
      },
    });
    editReference(later(root), "poster", "logo", { role: "guide", note: "   ", retired: false });
    expect(manifest().references[0].note).toBeNull();
  });

  test("retiring keeps the file and the record, and restoring puts it back in use", () => {
    const { root, context, image, manifest, session } = setup();
    addReference(context, "poster", { file: image("logo.png"), role: "fixed" });
    editReference(later(root), "poster", "logo", { role: "fixed", note: null, retired: true });
    expect(manifest().references[0].retired_at).toBe("2026-12-03T10:00:00.000Z");
    expect(existsSync(join(session, "references/logo.png"))).toBe(true);
    expect(validateSession(session)).toEqual([]);
    editReference(later(root), "poster", "logo", { role: "fixed", note: null, retired: false });
    expect(manifest().references[0].retired_at).toBeNull();
  });

  test("saving what is already stored changes nothing", () => {
    const { root, context, image, manifest } = setup();
    addReference(context, "poster", { file: image("logo.png"), note: "Theirs." });
    expect(
      editReference(later(root), "poster", "logo", { role: "guide", note: "Theirs.", retired: false }),
    ).toMatchObject({ ok: true, value: { changed: false } });
    expect(manifest().references[0].changed_at).toBeUndefined();
  });

  test("an unknown reference and a malformed edit are refused", () => {
    const { context } = setup();
    expect(
      editReference(context, "poster", "nope", { role: "guide", note: null, retired: false }),
    ).toMatchObject({
      ok: false,
      error: { code: "STUDIO_REFERENCE_UNKNOWN" },
    });
    expect(editReference(context, "poster", "nope", { role: "loud" })).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
  });

  test("the agent's tool leaves a note and a role the person set on the page, and says so", () => {
    const { context, image, manifest } = setup();
    const logo = image("logo.png");
    addReference(context, "poster", { file: logo, role: "guide", note: "Agent's version of my words" });
    editReference(context, "poster", "logo", { role: "fixed", note: "My own words", retired: false });
    const again = addReference(context, "poster", { file: logo, role: "guide", note: "Other words" });
    expect(again).toMatchObject({
      ok: true,
      value: { changed: false, reference: { role: "fixed", note: "My own words" } },
    });
    expect(again.ok && again.value.kept).toHaveLength(2);
    expect(manifest().references[0]).toMatchObject({ role: "fixed", note: "My own words" });
  });

  test("the agent's tool can still set a note where the person left none", () => {
    const { context, manifest } = setup();
    const bytes = solidPng(20, 20, [9, 9, 9]);
    addPageReference(context, "poster", bytes, "swatch.png");
    const path = join(mkdtempSync(join(tmpdir(), "selection-refs-")), "swatch.png");
    writeFileSync(path, bytes);
    expect(
      addReference(context, "poster", { file: path, role: "fixed", note: "They said: keep this blue" }),
    ).toMatchObject({
      ok: true,
      value: { changed: true, reference: { role: "guide", note: "They said: keep this blue" } },
    });
    expect(manifest().references).toHaveLength(1);
  });

  test("the agent's tool does not restore a retired reference", () => {
    const { context, image, manifest } = setup();
    const logo = image("logo.png");
    addReference(context, "poster", { file: logo });
    editReference(context, "poster", "logo", { role: "guide", note: null, retired: true });
    const again = addReference(context, "poster", { file: logo, note: "Use it again" });
    expect(again).toMatchObject({ ok: true, value: { created: false, changed: false } });
    expect(again.ok && again.value.kept[0]).toMatch(/^retired:/);
    expect(manifest().references[0]).toMatchObject({ note: null });
    expect(manifest().references[0].retired_at).toBeTruthy();
  });
});

describe("using a variant as a reference from the review page", () => {
  test("the variant's image is copied byte for byte and recorded as that round and variant", () => {
    const { root, session } = rootWithDemoSession();
    const added = addVariantReference(contextFor(root), "demo", { round: 1, variant_id: "v02" });
    expect(added).toMatchObject({
      ok: true,
      value: {
        created: true,
        reference: {
          id: "r01-v02",
          file: "r01-v02.png",
          role: "guide",
          note: null,
          provenance: { kind: "variant", session: "demo", round: 1, variant_id: "v02" },
          set_on_page: ["role"],
        },
      },
    });
    expect(readFileSync(join(session, "references/r01-v02.png"))).toEqual(
      readFileSync(join(session, "rounds/01/variants/v02.png")),
    );
    expect(validateSession(session)).toEqual([]);
  });

  test("the same variant twice, or by the agent's path afterwards, is one reference", () => {
    const { root, session } = rootWithDemoSession();
    const context = contextFor(root);
    addVariantReference(context, "demo", { round: 1, variant_id: "v02" });
    expect(addVariantReference(context, "demo", { round: 1, variant_id: "v02" })).toMatchObject({
      ok: true,
      value: { created: false, reference: { id: "r01-v02" } },
    });
    expect(
      addReference(context, "demo", { file: join(session, "rounds/01/variants/v02.png") }),
    ).toMatchObject({ ok: true, value: { created: false, reference: { id: "r01-v02" } } });
  });

  test("an unknown variant and a malformed request are refused", () => {
    const { root } = rootWithDemoSession();
    expect(addVariantReference(contextFor(root), "demo", { round: 1, variant_id: "v99" })).toMatchObject({
      ok: false,
      error: { code: "STUDIO_VARIANT_UNKNOWN" },
    });
    expect(addVariantReference(contextFor(root), "demo", { round: "one" })).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT" },
    });
  });
});
