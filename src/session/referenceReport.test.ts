import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { readFeedback } from "./feedback.js";
import { judgeRound } from "./judgmentWrites.js";
import { roundRecordSchema } from "./records.js";
import { referencesChangedSince, referencesForRound, referencesInUse } from "./referenceReport.js";
import { addPageReference, editReference } from "./references.js";
import { startNextRound } from "./sessionOperations.js";
import { contextFor, rootWithDemoSession, solidPng } from "./testing.js";

// The demo session: one guide, palette-swatch, added at 09:00 on 1 December; round 1 started at 09:05 and
// round 2 at 10:10 the same day. Round 2 is ready.

const ROUND_1 = "2026-12-01T09:05:00.000Z";
const ROUND_2 = "2026-12-01T10:10:00.000Z";
const at = (root: string, time: string) => contextFor(root, `2026-12-01T${time}:00.000Z`);
const image = (shade: number) => solidPng(20, 20, [shade, 10, 10]);

describe("what the agent is told about references", () => {
  test("a folder written before 1.5.0 reports its references as files, in use and unchanged", () => {
    const { session } = rootWithDemoSession();
    expect(referencesForRound(session, ROUND_2)).toEqual({
      references: [
        {
          id: "palette-swatch",
          path: join(session, "references/palette-swatch.png"),
          role: "guide",
          note: "The orange I keep coming back to.",
          provenance: { kind: "file", source_path: "inputs/palette-swatch.png" },
          state: "unchanged",
        },
      ],
      references_retired: [],
    });
    expect(referencesChangedSince(session, ROUND_1)).toEqual([]);
  });

  test("before any round every reference is new", () => {
    const { session } = rootWithDemoSession();
    expect(referencesForRound(session, null).references[0]?.state).toBe("new");
  });

  test("one added, one edited and one retired after a round started are each told apart", () => {
    const { root, session } = rootWithDemoSession();
    addPageReference(at(root, "09:01"), "demo", image(1), "early.png");
    addPageReference(at(root, "10:30"), "demo", image(2), "late.png");
    editReference(at(root, "10:40"), "demo", "palette-swatch", {
      role: "fixed",
      note: "Exactly this.",
      retired: false,
    });
    editReference(at(root, "10:50"), "demo", "early", { role: "guide", note: null, retired: true });

    const forRound = referencesForRound(session, ROUND_2);
    expect(forRound.references.map(({ id, state, role }) => `${id}:${state}:${role}`)).toEqual([
      "palette-swatch:changed:fixed",
      "late:new:guide",
    ]);
    expect(forRound.references_retired).toEqual(["early"]);
    expect(referencesChangedSince(session, ROUND_2).map(({ id, change }) => `${id}:${change}`)).toEqual([
      "palette-swatch:changed",
      "early:retired",
      "late:added",
    ]);
    expect(referencesInUse(session).map(({ id }) => id)).toEqual(["palette-swatch", "late"]);
  });

  test("a reference added and retired within one round is not mentioned, and a restored one is changed", () => {
    const { root, session } = rootWithDemoSession();
    addPageReference(at(root, "10:30"), "demo", image(3), "oops.png");
    editReference(at(root, "10:31"), "demo", "oops", { role: "guide", note: null, retired: true });
    expect(referencesChangedSince(session, ROUND_2)).toEqual([]);
    editReference(at(root, "10:32"), "demo", "oops", { role: "guide", note: null, retired: false });
    expect(referencesChangedSince(session, ROUND_2).map(({ id, change }) => `${id}:${change}`)).toEqual([
      "oops:added",
    ]);
  });

  test("a reference added after a round was judged is named in that round's feedback, and the round's files are unchanged", () => {
    const { root, session } = rootWithDemoSession();
    judge(session, "02");
    const roundFiles = () =>
      ["round.json", "judgments.json"].map((file) => readFileSync(join(session, "rounds/02", file), "utf8"));
    const before = roundFiles();
    expect(addPageReference(at(root, "11:00"), "demo", image(4), "after.png").ok).toBe(true);
    expect(roundFiles()).toEqual(before);
    expect(readFeedback(contextFor(root), "demo")).toMatchObject({
      ok: true,
      value: { status: "judged", references_changed: [{ id: "after", change: "added" }] },
    });
  });

  test("start_round returns every reference in use against the round before it", () => {
    const { root, session } = rootWithDemoSession();
    judge(session, "02");
    addPageReference(at(root, "10:30"), "demo", image(5), "late.png");
    const started = startNextRound(contextFor(root), "demo");
    expect(started).toMatchObject({
      ok: true,
      value: {
        round: 3,
        references: [
          { id: "palette-swatch", state: "unchanged" },
          { id: "late", state: "new", provenance: { kind: "page", file_name: "late.png" } },
        ],
        references_retired: [],
      },
    });
  });
});

/** Sends a ready round of the demo, as the review page's Send does. */
function judge(session: string, round: string) {
  const roundDirectory = join(session, "rounds", round);
  const record = roundRecordSchema.parse(
    JSON.parse(readFileSync(join(roundDirectory, "round.json"), "utf8")),
  );
  const judged = judgeRound(
    { sessionDirectory: session, roundDirectory, round: record },
    { personNote: null, direction: null },
    new Date("2026-12-01T10:20:00.000Z"),
  );
  expect(judged.ok).toBe(true);
}
