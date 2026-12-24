import { existsSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { validateSession } from "./readSession.js";
import { ensureSession, readyRound, startNextRound } from "./sessionOperations.js";
import { contextFor, createTemporaryRoot, rootWithDemoSession, solidPng } from "./testing.js";
import { addVariant } from "./variants.js";

const BRIEF = {
  title: "Poster",
  direction: "Bold.",
  required_copy: ["Hi"],
  canvas: { width_px: 64, height_px: 40 },
  max_variants: 2,
};

function setup() {
  const root = createTemporaryRoot();
  const context = contextFor(root);
  ensureSession(context, "poster", BRIEF);
  const round = startNextRound(context, "poster");
  if (!round.ok) {
    throw new Error(round.error.message);
  }
  const outside = mkdtempSync(join(tmpdir(), "selection-render-"));
  const render = (name: string, width = 64, height = 40, directory = outside) => {
    const path = join(directory, name);
    writeFileSync(path, solidPng(width, height, [200, 80, 40]));
    return path;
  };
  return {
    root,
    context,
    render,
    variants: round.value.variants_path,
    session: join(root, "selection/poster"),
  };
}

describe("adding a variant", () => {
  test("an image written into the round's variants folder is recorded in place", () => {
    const { context, render, variants, session } = setup();
    render("first.png", 64, 40, variants);
    const added = addVariant(context, "poster", {
      image_path: "first.png",
      tool: "svg",
      settings: { layout: "split" },
      seed: 7,
    });
    expect(added).toMatchObject({
      ok: true,
      value: {
        round: 1,
        replaced: false,
        variant_count: 1,
        max_variants: 2,
        variant: {
          id: "first",
          number: 1,
          image: "variants/first.png",
          tool: "svg",
          seed: 7,
          responds_to: [],
        },
      },
    });
    expect(JSON.parse(readFileSync(join(variants, "first.json"), "utf8"))).toMatchObject({
      schema_version: "1.2.0",
      settings: { layout: "split" },
    });
    expect(validateSession(session)).toEqual([]);
  });

  test("an image rendered anywhere else is copied in under the variant's ID", () => {
    const { context, render, variants } = setup();
    const added = addVariant(context, "poster", { image_path: render("draft.png"), tool: "ImageMagick 7" });
    expect(added).toMatchObject({
      ok: true,
      value: {
        variant: { id: "v01", image: "variants/v01.png", tool: "ImageMagick 7", seed: null, settings: {} },
      },
    });
    expect(existsSync(join(variants, "v01.png"))).toBe(true);
  });

  test("variants are numbered in the order they are added", () => {
    const { context, render } = setup();
    addVariant(context, "poster", { image_path: render("a.png"), tool: "svg" });
    expect(addVariant(context, "poster", { image_path: render("b.png"), tool: "svg" })).toMatchObject({
      ok: true,
      value: { variant: { id: "v02", number: 2 }, variant_count: 2 },
    });
  });

  test("adding the same ID again replaces that variant and keeps its position", () => {
    const { context, render, variants } = setup();
    addVariant(context, "poster", { image_path: render("a.png"), tool: "svg" });
    addVariant(context, "poster", { image_path: render("b.png"), tool: "svg" });
    const replaced = addVariant(context, "poster", {
      image_path: render("a2.png"),
      id: "v01",
      tool: "satori",
    });
    expect(replaced).toMatchObject({
      ok: true,
      value: { replaced: true, variant_count: 2, variant: { id: "v01", number: 1, tool: "satori" } },
    });
    expect(readdirSync(variants).sort()).toEqual(["v01.json", "v01.png", "v02.json", "v02.png"]);
  });

  test("an image in the folder names its variant, and adding it again replaces that variant", () => {
    const { context, render, variants } = setup();
    render("v03.png", 64, 40, variants);
    expect(addVariant(context, "poster", { image_path: "v03.png", tool: "svg" })).toMatchObject({
      ok: true,
      value: { replaced: false, variant: { id: "v03", number: 1 } },
    });
    render("v03.png", 64, 40, variants);
    expect(addVariant(context, "poster", { image_path: "v03.png", tool: "satori" })).toMatchObject({
      ok: true,
      value: { replaced: true, variant_count: 1, variant: { id: "v03", number: 1, tool: "satori" } },
    });
  });

  test("two variants cannot show the same file", () => {
    const { context, render, variants } = setup();
    render("a.png", 64, 40, variants);
    addVariant(context, "poster", { image_path: "a.png", tool: "svg" });
    const second = addVariant(context, "poster", { image_path: "a.png", id: "other", tool: "svg" });
    expect(second).toMatchObject({ ok: false, error: { code: "STUDIO_VARIANT_IMAGE_SHARED" } });
    expect(second.ok ? "" : second.error.message).toContain('id "a"');
  });

  test("replacing a variant removes its old image and nobody else's", () => {
    const { context, render, variants, session } = setup();
    addVariant(context, "poster", { image_path: render("a.png"), tool: "svg" });
    render("keep.png", 64, 40, variants);
    addVariant(context, "poster", { image_path: "keep.png", tool: "svg" });
    render("redo.png", 64, 40, variants);
    expect(addVariant(context, "poster", { image_path: "redo.png", id: "v01", tool: "svg" }).ok).toBe(true);
    expect(readdirSync(variants).sort()).toEqual(["keep.json", "keep.png", "redo.png", "v01.json"]);
    expect(validateSession(session)).toEqual([]);
  });

  test("copying an image in never overwrites a file that is not that variant's own", () => {
    const { context, render, variants } = setup();
    const orphan = render("v01.png", 64, 40, variants);
    const before = readFileSync(orphan);
    const outside = render("outside.png");
    expect(addVariant(context, "poster", { image_path: outside, id: "v01", tool: "svg" })).toMatchObject({
      ok: true,
      value: { variant: { id: "v01", image: "variants/v01-2.png" } },
    });
    expect(readFileSync(orphan).equals(before)).toBe(true);
  });

  test("a file name the review page could not serve is refused, with the name to use", () => {
    const { context, render, variants } = setup();
    render("my poster.png", 64, 40, variants);
    const result = addVariant(context, "poster", { image_path: "my poster.png", tool: "svg" });
    expect(result).toMatchObject({ ok: false, error: { code: "STUDIO_VARIANT_IMAGE_NAME" } });
    expect(result.ok ? "" : result.error.message).toContain("v01.png");
  });

  test("an image at the wrong size is refused with both sizes and what to do", () => {
    const { context, render, variants } = setup();
    const result = addVariant(context, "poster", { image_path: render("big.png", 128, 80), tool: "svg" });
    expect(result).toMatchObject({
      ok: false,
      error: { code: "STUDIO_VARIANT_IMAGE_SIZE", retryable: false },
    });
    expect(result.ok ? "" : result.error.message).toMatch(/128×80.*64×40.*Re-render/);
    expect(readdirSync(variants)).toEqual([]);
  });

  test.each([
    ["a missing image", (_r: ReturnType<typeof setup>) => "/no/such.png", "STUDIO_VARIANT_IMAGE_MISSING"],
    [
      "a file that is not an image",
      (r: ReturnType<typeof setup>) => {
        const path = join(r.root, "notes.png");
        writeFileSync(path, "hello");
        return path;
      },
      "STUDIO_VARIANT_IMAGE_FORMAT",
    ],
  ])("%s is refused", (_name, makePath, code) => {
    const r = setup();
    expect(addVariant(r.context, "poster", { image_path: makePath(r), tool: "svg" })).toMatchObject({
      ok: false,
      error: { code },
    });
  });

  test("a malformed variant is refused at the call and names the field", () => {
    const { context, render } = setup();
    const result = addVariant(context, "poster", { image_path: render("a.png"), tool: "", text_boxes: [] });
    expect(result).toMatchObject({
      ok: false,
      error: { code: "INVALID_ARGUMENT", message: expect.stringContaining("tool") },
    });
  });

  test("the round's limit holds", () => {
    const { context, render } = setup();
    addVariant(context, "poster", { image_path: render("a.png"), tool: "svg" });
    addVariant(context, "poster", { image_path: render("b.png"), tool: "svg" });
    expect(addVariant(context, "poster", { image_path: render("c.png"), tool: "svg" })).toMatchObject({
      ok: false,
      error: { code: "STUDIO_ROUND_LIMIT", message: expect.stringContaining("ready_round") },
    });
  });

  test("an invented judgment ID is refused and nothing is left behind", () => {
    const { context, render, variants } = setup();
    const result = addVariant(context, "poster", {
      image_path: render("a.png"),
      tool: "svg",
      responds_to: ["j-99"],
    });
    expect(result).toMatchObject({ ok: false, error: { code: "STUDIO_VARIANT_INVALID" } });
    expect(result.ok ? [] : result.error.issues).toContainEqual(
      expect.objectContaining({ code: "STUDIO_VARIANT_RESPONDS_TO" }),
    );
    expect(readdirSync(variants)).toEqual([]);
  });

  test("a variant can respond to a judgment from an earlier round", () => {
    const { root, session } = rootWithDemoSession();
    const context = contextFor(root);
    // The fixture's round 2 is ready; judge it by hand so a third round can start.
    const roundPath = join(session, "rounds/02/round.json");
    writeFileSync(
      roundPath,
      JSON.stringify({
        ...JSON.parse(readFileSync(roundPath, "utf8")),
        status: "judged",
        judged_at: "2026-12-01T11:00:00.000Z",
        person_note: null,
      }),
    );
    const judgmentsPath = join(session, "rounds/02/judgments.json");
    writeFileSync(
      judgmentsPath,
      JSON.stringify({ ...JSON.parse(readFileSync(judgmentsPath, "utf8")), locked: true }),
    );
    const judgmentId = JSON.parse(readFileSync(join(session, "rounds/01/judgments.json"), "utf8"))
      .judgments[0].id as string;
    const round = startNextRound(context, "demo");
    expect(round.ok).toBe(true);
    const image = join(root, "next.png");
    writeFileSync(image, solidPng(640, 400, [10, 20, 30]));
    expect(
      addVariant(context, "demo", { image_path: image, tool: "svg", responds_to: [judgmentId] }),
    ).toMatchObject({
      ok: true,
      value: { round: 3, variant: { responds_to: [judgmentId] } },
    });
  });

  test("a round that is no longer rendering takes no more variants", () => {
    const { context, render } = setup();
    addVariant(context, "poster", { image_path: render("a.png"), tool: "svg" });
    readyRound(context, "poster", "One.");
    expect(addVariant(context, "poster", { image_path: render("b.png"), tool: "svg" })).toMatchObject({
      ok: false,
      error: { code: "STUDIO_ROUND_OPEN" },
    });
  });
});

describe("what a refused or unusual add leaves behind", () => {
  test("a damaged record survives a refused replacement", () => {
    const { context, render, variants } = setup();
    writeFileSync(join(variants, "v01.json"), "{ damaged");
    const refused = addVariant(context, "poster", {
      image_path: render("a.png"),
      id: "v01",
      tool: "svg",
      responds_to: ["j-99"],
    });
    expect(refused.ok).toBe(false);
    expect(readFileSync(join(variants, "v01.json"), "utf8")).toBe("{ damaged");
  });

  test("a link in the variants folder is copied in as a real file", () => {
    const { context, render, variants, session } = setup();
    symlinkSync(render("target.png"), join(variants, "link.png"));
    expect(addVariant(context, "poster", { image_path: "link.png", tool: "svg" })).toMatchObject({
      ok: true,
      value: { variant: { id: "v01", image: "variants/v01.png" } },
    });
    expect(validateSession(session)).toEqual([]);
  });
});
