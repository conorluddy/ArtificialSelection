import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { readFeedback, waitForFeedback } from "./feedback.js";
import { ensureSession, startNextRound } from "./sessionOperations.js";
import { contextFor, createTemporaryRoot, rootWithDemoSession } from "./testing.js";

/** Marks the fixture's round 2 judged the way the review page would. */
function judgeRoundTwo(session: string, personNote: string | null, direction?: string | null): void {
  const judgmentsPath = join(session, "rounds/02/judgments.json");
  writeFileSync(
    judgmentsPath,
    JSON.stringify({ ...JSON.parse(readFileSync(judgmentsPath, "utf8")), locked: true }),
  );
  const roundPath = join(session, "rounds/02/round.json");
  const round = JSON.parse(readFileSync(roundPath, "utf8"));
  writeFileSync(
    roundPath,
    JSON.stringify({
      ...round,
      status: "judged",
      judged_at: "2026-12-01T11:00:00.000Z",
      person_note: personNote,
      ...(direction === undefined ? {} : { next_direction: direction }),
    }),
  );
}

describe("reading feedback", () => {
  test("a judged round returns its judgments, the person's note and the round summary", () => {
    const { root, session } = rootWithDemoSession();
    judgeRoundTwo(session, "Nearly.");
    expect(readFeedback(contextFor(root), "demo")).toMatchObject({
      ok: true,
      value: {
        status: "judged",
        round: 2,
        person_note: "Nearly.",
        summary: expect.stringContaining("Narrowed"),
        judgments: { locked: true },
      },
    });
  });

  test("the direction sent with the round comes back with it, and the next round is told it", () => {
    const { root, session } = rootWithDemoSession();
    judgeRoundTwo(session, null, "refine");
    expect(readFeedback(contextFor(root), "demo")).toMatchObject({
      ok: true,
      value: { status: "judged", person_note: null, next_direction: "refine" },
    });
    expect(startNextRound(contextFor(root), "demo")).toMatchObject({
      ok: true,
      value: { round: 3, previous_direction: "refine" },
    });
  });

  test("a round judged before directions existed reports none, whatever its note says", () => {
    const { root, session } = rootWithDemoSession();
    judgeRoundTwo(session, "For the next round, explore new directions rather than refining these.");
    expect(readFeedback(contextFor(root), "demo")).toMatchObject({
      ok: true,
      value: { next_direction: null },
    });
    expect(startNextRound(contextFor(root), "demo")).toMatchObject({
      ok: true,
      value: { previous_direction: null },
    });
  });

  test("flags come back apart from the region judgments, and a file without them has none", () => {
    const { root, session } = rootWithDemoSession();
    judgeRoundTwo(session, null);
    expect(readFeedback(contextFor(root), "demo")).toMatchObject({ ok: true, value: { flags: [] } });

    const judgmentsPath = join(session, "rounds/02/judgments.json");
    const flags = [
      { variant_id: "v01", flag: "reject" },
      { variant_id: "v02", flag: "pick" },
    ];
    writeFileSync(
      judgmentsPath,
      JSON.stringify({ ...JSON.parse(readFileSync(judgmentsPath, "utf8")), flags }),
    );
    const feedback = readFeedback(contextFor(root), "demo");
    expect(feedback).toMatchObject({ ok: true, value: { flags } });
    expect(
      feedback.ok && feedback.value.status === "judged" ? feedback.value.judgments : {},
    ).not.toHaveProperty("flags");
  });

  test("a ready round is pending, which is an answer and not an error", () => {
    const { root } = rootWithDemoSession();
    expect(readFeedback(contextFor(root), "demo")).toEqual({
      ok: true,
      value: { status: "pending", session: "demo", round: 2, waited_seconds: 0 },
    });
  });

  test("a rendering round cannot be asked about", () => {
    const root = createTemporaryRoot();
    ensureSession(contextFor(root), "poster", {
      title: "P",
      direction: "",
      required_copy: [],
      canvas: { width_px: 64, height_px: 64 },
    });
    startNextRound(contextFor(root), "poster");
    expect(readFeedback(contextFor(root), "poster")).toMatchObject({
      ok: false,
      error: { code: "STUDIO_ROUND_OPEN", message: expect.stringContaining("ready_round") },
    });
  });
});

describe("waiting for feedback", () => {
  test("gives up after the wait and says how long it waited", async () => {
    const { root } = rootWithDemoSession();
    const startedAtMs = Date.now();
    expect(await waitForFeedback(contextFor(root), "demo", { waitSeconds: 0.3 })).toMatchObject({
      ok: true,
      value: { status: "pending", round: 2 },
    });
    expect(Date.now() - startedAtMs).toBeGreaterThanOrEqual(250);
  });

  test("returns as soon as the person sends the round", async () => {
    const { root, session } = rootWithDemoSession();
    const waiting = waitForFeedback(contextFor(root), "demo", { waitSeconds: 10 });
    setTimeout(() => judgeRoundTwo(session, null), 300);
    const startedAtMs = Date.now();
    expect(await waiting).toMatchObject({ ok: true, value: { status: "judged", round: 2 } });
    expect(Date.now() - startedAtMs).toBeLessThan(3000);
  });

  test("an abort ends the wait early", async () => {
    const { root } = rootWithDemoSession();
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 100);
    const startedAtMs = Date.now();
    expect(
      await waitForFeedback(contextFor(root), "demo", { waitSeconds: 10, signal: controller.signal }),
    ).toMatchObject({ ok: true, value: { status: "pending" } });
    expect(Date.now() - startedAtMs).toBeLessThan(2000);
  });
});
