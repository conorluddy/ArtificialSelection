import { describe, expect, test } from "vitest";
import type { RoundRecord, SessionBrief } from "./records.js";
import {
  emptyJudgments,
  ensureJudgmentsEditable,
  lockJudgments,
  markRoundJudged,
  markRoundReady,
  maxVariantsFor,
  startRound,
} from "./roundStatus.js";

const brief: SessionBrief = {
  schema_version: "1.0.0",
  title: "Study",
  direction: "",
  required_copy: [],
  canvas: { width_px: 640, height_px: 400 },
  created_at: "2026-12-01T09:00:00.000Z",
};
const at = "2026-12-01T10:00:00.000Z";

function readyRound(): RoundRecord {
  const ready = markRoundReady(startRound({ number: 1, brief, at }), {
    variantCount: 3,
    summary: "Three layouts.",
    at,
  });
  if (!ready.ok) {
    throw new Error(ready.error.message);
  }
  return ready.value;
}

function judgedRound(): RoundRecord {
  const judged = markRoundJudged(readyRound(), { personNote: null, direction: null, at });
  if (!judged.ok) {
    throw new Error(judged.error.message);
  }
  return judged.value;
}

describe("round limits", () => {
  test("a brief without max_variants allows 12 per round", () => {
    expect(maxVariantsFor(brief)).toBe(12);
    expect(startRound({ number: 1, brief, at }).max_variants).toBe(12);
  });

  test("a new round starts rendering with the brief's limit", () => {
    expect(startRound({ number: 2, brief: { ...brief, max_variants: 4 }, at })).toMatchObject({
      number: 2,
      status: "rendering",
      max_variants: 4,
      variant_count: 0,
      summary: null,
    });
  });
});

describe("rendering → ready", () => {
  test("a rendering round with variants and a summary becomes ready", () => {
    expect(readyRound()).toMatchObject({
      status: "ready",
      variant_count: 3,
      summary: "Three layouts.",
      ready_at: at,
    });
  });

  test.each([0, 13])("a round with %i variants cannot be marked ready", (variantCount) => {
    const outcome = markRoundReady(startRound({ number: 1, brief, at }), { variantCount, summary: "x", at });
    expect(outcome).toMatchObject({ ok: false, error: { code: "STUDIO_ROUND_LIMIT", retryable: false } });
  });

  test("a round without a summary cannot be marked ready", () => {
    const outcome = markRoundReady(startRound({ number: 1, brief, at }), {
      variantCount: 2,
      summary: "  ",
      at,
    });
    expect(outcome).toMatchObject({ ok: false, error: { code: "STUDIO_ROUND_SUMMARY" } });
  });

  test.each([
    ["ready", readyRound],
    ["judged", judgedRound],
  ] as const)("a %s round cannot be marked ready again", (_status, make) => {
    expect(markRoundReady(make(), { variantCount: 2, summary: "x", at })).toMatchObject({
      ok: false,
      error: { code: "STUDIO_ROUND_TRANSITION" },
    });
  });
});

describe("ready → judged", () => {
  test("a ready round becomes judged with the person's note", () => {
    const outcome = markRoundJudged(readyRound(), { personNote: "Closer.", direction: null, at });
    expect(outcome).toMatchObject({
      ok: true,
      value: { status: "judged", judged_at: at, person_note: "Closer.", next_direction: null },
    });
  });

  test("the direction the person chose is stored beside the note, and the note is left as typed", () => {
    const outcome = markRoundJudged(readyRound(), { personNote: "Closer.", direction: "refine", at });
    expect(outcome).toMatchObject({
      ok: true,
      value: { person_note: "Closer.", next_direction: "refine" },
    });
  });

  test("a rendering round cannot skip to judged", () => {
    expect(
      markRoundJudged(startRound({ number: 1, brief, at }), { personNote: null, direction: null, at }),
    ).toMatchObject({
      ok: false,
      error: { code: "STUDIO_ROUND_TRANSITION" },
    });
  });

  test("a judged round cannot be judged again", () => {
    const outcome = markRoundJudged(judgedRound(), { personNote: null, direction: null, at });
    expect(outcome.ok ? "" : outcome.error.message).toContain("final");
  });
});

describe("judgment editing", () => {
  test("only a ready round accepts judgments", () => {
    expect(ensureJudgmentsEditable(readyRound()).ok).toBe(true);
    expect(ensureJudgmentsEditable(startRound({ number: 1, brief, at }))).toMatchObject({
      ok: false,
      error: { code: "STUDIO_JUDGMENTS_LOCKED" },
    });
    expect(ensureJudgmentsEditable(judgedRound())).toMatchObject({
      ok: false,
      error: { code: "STUDIO_JUDGMENTS_LOCKED" },
    });
  });

  test("locking judgments is idempotent", () => {
    const locked = lockJudgments(emptyJudgments(1));
    expect(locked.locked).toBe(true);
    expect(lockJudgments(locked)).toBe(locked);
  });
});
