import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { ensureSession, readyRound, reopenSession, startNextRound } from "./sessionOperations.js";
import { contextFor, createTemporaryRoot, DEMO_FIXTURE_DIRECTORY, rootWithDemoSession } from "./testing.js";

const BRIEF = {
  title: "Poster",
  direction: "Bold.",
  required_copy: ["Hi"],
  canvas: { width_px: 640, height_px: 400 },
  max_variants: 3,
};

/** Puts one real variant, copied from the fixture, into a round that is rendering. */
function addRenderedVariant(root: string, session: string, round: string): void {
  const variants = join(root, "selection", session, "rounds", round, "variants");
  cpSync(join(DEMO_FIXTURE_DIRECTORY, "rounds/01/variants/v01.png"), join(variants, "v01.png"));
  const record = JSON.parse(
    readFileSync(join(DEMO_FIXTURE_DIRECTORY, "rounds/01/variants/v01.json"), "utf8"),
  );
  writeFileSync(join(variants, "v01.json"), JSON.stringify({ ...record, responds_to: [] }));
}

function readRound(root: string, session: string, round: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(root, "selection", session, "rounds", round, "round.json"), "utf8"));
}

describe("opening a session", () => {
  test("creates the session brief once and is a no-op when repeated", () => {
    const root = createTemporaryRoot();
    const first = ensureSession(contextFor(root), "poster", BRIEF);
    expect(first).toMatchObject({ ok: true, value: { created: true, path: join(root, "selection/poster") } });
    expect(existsSync(join(root, "selection/poster/brief.json"))).toBe(true);
    const again = ensureSession(contextFor(root, "2027-01-01T00:00:00.000Z"), "poster", BRIEF);
    expect(again).toMatchObject({
      ok: true,
      value: { created: false, brief: { created_at: "2026-12-02T09:00:00.000Z" } },
    });
  });

  test("the same brief with its fields in another order is still the same brief", () => {
    const root = createTemporaryRoot();
    ensureSession(contextFor(root), "poster", BRIEF);
    const reordered = {
      max_variants: 3,
      canvas: { height_px: 400, width_px: 640 },
      required_copy: ["Hi"],
      direction: "Bold.",
      title: "Poster",
    };
    expect(ensureSession(contextFor(root), "poster", reordered)).toMatchObject({
      ok: true,
      value: { created: false },
    });
  });

  test("a different brief for an existing session is an actionable error", () => {
    const root = createTemporaryRoot();
    ensureSession(contextFor(root), "poster", BRIEF);
    expect(ensureSession(contextFor(root), "poster", { ...BRIEF, direction: "Quiet." })).toMatchObject({
      ok: false,
      error: { code: "STUDIO_BRIEF_CONFLICT", retryable: false },
    });
  });

  test("an invalid brief is rejected, names the field, and leaves no folder behind", () => {
    const root = createTemporaryRoot();
    const result = ensureSession(contextFor(root), "poster", { title: "No canvas" });
    expect(result).toMatchObject({
      ok: false,
      error: { code: "STUDIO_SCHEMA_INVALID", message: expect.stringContaining("canvas") },
    });
    expect(existsSync(join(root, "selection/poster"))).toBe(false);
  });

  test("a field the contract dropped is refused", () => {
    const root = createTemporaryRoot();
    expect(ensureSession(contextFor(root), "poster", { ...BRIEF, safe_zone: "tiktok" })).toMatchObject({
      ok: false,
      error: { code: "STUDIO_SCHEMA_INVALID" },
    });
  });

  test("an existing session reopens without a brief", () => {
    const { root } = rootWithDemoSession();
    expect(reopenSession(contextFor(root), "demo")).toMatchObject({
      ok: true,
      value: { created: false, brief: { title: "Poster study" } },
    });
    expect(reopenSession(contextFor(root), "nope")).toMatchObject({
      ok: false,
      error: { code: "STUDIO_BRIEF_MISSING" },
    });
  });
});

describe("starting a round", () => {
  test("is refused while the latest round is not judged, and says what unblocks it", () => {
    const { root } = rootWithDemoSession();
    expect(startNextRound(contextFor(root), "demo")).toMatchObject({
      ok: false,
      error: { code: "STUDIO_ROUND_OPEN", message: expect.stringContaining("get_feedback") },
    });
  });

  test("creates the first round of a new session in rendering", () => {
    const root = createTemporaryRoot();
    ensureSession(contextFor(root), "poster", BRIEF);
    const result = startNextRound(contextFor(root), "poster");
    expect(result).toMatchObject({
      ok: true,
      value: { round: 1, max_variants: 3, variants_path: join(root, "selection/poster/rounds/01/variants") },
    });
    expect(readRound(root, "poster", "01")).toMatchObject({ status: "rendering", max_variants: 3 });
    expect(existsSync(join(root, "selection/poster/rounds/01/variants"))).toBe(true);
  });

  test("an unknown session says how to create it", () => {
    expect(startNextRound(contextFor(createTemporaryRoot()), "nope")).toMatchObject({
      ok: false,
      error: { code: "STUDIO_BRIEF_MISSING", message: expect.stringContaining("open_session") },
    });
  });

  test("a damaged round file is reported with where and how to fix it", () => {
    const { root, session } = rootWithDemoSession();
    writeFileSync(join(session, "rounds/02/round.json"), "{");
    const result = startNextRound(contextFor(root), "demo");
    expect(result).toMatchObject({ ok: false, error: { code: "STUDIO_ROUND_MISSING" } });
    expect(result.ok ? [] : result.error.issues).toContainEqual(
      expect.objectContaining({ code: "STUDIO_SCHEMA_INVALID", file: "rounds/02/round.json" }),
    );
  });
});

describe("marking a round ready", () => {
  function sessionWithOpenRound(): string {
    const root = createTemporaryRoot();
    ensureSession(contextFor(root), "poster", BRIEF);
    startNextRound(contextFor(root), "poster");
    return root;
  }

  test("counts variants, writes an empty judgments file and marks the round ready", () => {
    const root = sessionWithOpenRound();
    addRenderedVariant(root, "poster", "01");
    expect(readyRound(contextFor(root), "poster", "First look.")).toMatchObject({
      ok: true,
      value: { round: 1, variant_count: 1, status: "ready" },
    });
    const judgments = JSON.parse(
      readFileSync(join(root, "selection/poster/rounds/01/judgments.json"), "utf8"),
    );
    expect(judgments).toMatchObject({ round: 1, locked: false, judgments: [] });
  });

  test("a round with no variants stays rendering", () => {
    const root = sessionWithOpenRound();
    expect(readyRound(contextFor(root), "poster", "Nothing.")).toMatchObject({
      ok: false,
      error: { code: "STUDIO_ROUND_LIMIT" },
    });
    expect(readRound(root, "poster", "01").status).toBe("rendering");
  });

  test("needs a summary", () => {
    const root = sessionWithOpenRound();
    expect(readyRound(contextFor(root), "poster", " ")).toMatchObject({
      ok: false,
      error: { code: "STUDIO_ROUND_SUMMARY" },
    });
  });

  test("a variant record without its image is reported and the round is restored", () => {
    const root = sessionWithOpenRound();
    addRenderedVariant(root, "poster", "01");
    rmSync(join(root, "selection/poster/rounds/01/variants/v01.png"));
    const result = readyRound(contextFor(root), "poster", "Broken.");
    expect(result).toMatchObject({ ok: false, error: { code: "STUDIO_ROUND_INVALID" } });
    expect(readRound(root, "poster", "01").status).toBe("rendering");
    expect(existsSync(join(root, "selection/poster/rounds/01/judgments.json"))).toBe(false);
  });
});
