import { existsSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { addAttachment } from "./attachments.js";
import { MAX_ATTACHMENT_BYTES, MAX_UNCITED_ATTACHMENTS } from "./contract.js";
import { readFeedback } from "./feedback.js";
import { judgeRound, putJudgments, type RoundLocation } from "./judgmentWrites.js";
import { validateSession } from "./readSession.js";
import { type AttachmentRecord, roundRecordSchema } from "./records.js";
import { contextFor, rootWithDemoSession, solidPng } from "./testing.js";

// The demo fixture: round 01 is judged, round 02 is ready with two variants and no judgments. It was written
// before attachments existed.

const AT = "2026-12-02T10:00:00.000Z";
const RED = solidPng(40, 30, [200, 30, 30]);
const BLUE = solidPng(20, 20, [30, 30, 200]);

function locate(session: string, round: string): RoundLocation {
  const roundDirectory = join(session, "rounds", round);
  return {
    sessionDirectory: session,
    roundDirectory,
    round: roundRecordSchema.parse(JSON.parse(readFileSync(join(roundDirectory, "round.json"), "utf8"))),
  };
}

function stored(location: RoundLocation, bytes: Uint8Array): AttachmentRecord {
  const added = addAttachment(location, bytes);
  if (!added.ok) {
    throw new Error(added.error.message);
  }
  return added.value;
}

/** Round 02's judgments with one region and one judgment citing `attachments`. */
function judgmentsCiting(attachments: AttachmentRecord[] | undefined) {
  return {
    schema_version: "1.5.0",
    round: 2,
    locked: false,
    regions: [
      {
        id: "m1",
        variant_id: "v01",
        number: 3,
        rect: { x_px: 10, y_px: 10, width_px: 50, height_px: 40 },
        element_label: null,
        created_at: AT,
      },
    ],
    judgments: [
      {
        id: "j1",
        region_id: "m1",
        rating: 0,
        note: null,
        category: { id: "imagery", name: "Imagery", guidance: "Look at subject and crop." },
        ...(attachments ? { attachments } : {}),
        created_at: AT,
        updated_at: AT,
      },
    ],
    flags: [],
  };
}

const attachmentsIn = (session: string, round = "02") => {
  const directory = join(session, "rounds", round, "attachments");
  return existsSync(directory) ? readdirSync(directory) : [];
};

describe("storing an image for a note", () => {
  test("the file is named by its content, with its format and size, and the session stays valid", () => {
    const { session } = rootWithDemoSession();
    const attachment = stored(locate(session, "02"), RED);
    expect(attachment).toEqual({
      file: expect.stringMatching(/^[0-9a-f]{64}\.png$/),
      width_px: 40,
      height_px: 30,
    });
    expect(readFileSync(join(session, "rounds/02/attachments", attachment.file))).toEqual(RED);
    expect(validateSession(session)).toEqual([]);
  });

  test("the same image twice is one file", () => {
    const { session } = rootWithDemoSession();
    const first = stored(locate(session, "02"), RED);
    const second = stored(locate(session, "02"), RED);
    expect(second).toEqual(first);
    expect(attachmentsIn(session)).toEqual([first.file]);
  });

  test.each([
    ["text", Buffer.from("not an image at all, however long it goes on")],
    ["an SVG", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],
    ["nothing", Buffer.alloc(0)],
  ])("%s is refused and nothing is written", (_name, bytes) => {
    const { session } = rootWithDemoSession();
    const refused = addAttachment(locate(session, "02"), bytes);
    expect(refused).toMatchObject({ ok: false, error: { code: "STUDIO_ATTACHMENT_FORMAT" } });
    expect(attachmentsIn(session)).toEqual([]);
  });

  test("an image over the size limit is refused", () => {
    const { session } = rootWithDemoSession();
    const tooLarge = Buffer.concat([RED, Buffer.alloc(MAX_ATTACHMENT_BYTES)]);
    const refused = addAttachment(locate(session, "02"), tooLarge);
    expect(refused).toMatchObject({ ok: false, error: { code: "STUDIO_ATTACHMENT_TOO_LARGE" } });
    expect(attachmentsIn(session)).toEqual([]);
  });

  test("a judged round takes no more images", () => {
    const { session } = rootWithDemoSession();
    const refused = addAttachment(locate(session, "01"), RED);
    expect(refused).toMatchObject({ ok: false, error: { code: "STUDIO_JUDGMENTS_LOCKED" } });
    expect(attachmentsIn(session, "01")).toEqual([]);
  });
});

describe("images no judgment cites yet", () => {
  test("a ready round keeps the newest sixteen, and every image a judgment cites", () => {
    const { session } = rootWithDemoSession();
    const cited = stored(locate(session, "02"), RED);
    putJudgments(locate(session, "02"), judgmentsCiting([cited]));
    const uploads = Array.from({ length: MAX_UNCITED_ATTACHMENTS + 3 }, (_, index) => {
      const attachment = stored(locate(session, "02"), solidPng(8, 8, [index, 0, 0]));
      // Stored a second apart, as far as the folder can tell.
      const at = new Date(Date.UTC(2026, 11, 2, 10, 0, index));
      utimesSync(join(session, "rounds/02/attachments", attachment.file), at, at);
      return attachment.file;
    });
    const last = stored(locate(session, "02"), BLUE);
    const kept = attachmentsIn(session);
    expect(kept).toHaveLength(MAX_UNCITED_ATTACHMENTS + 1);
    expect(kept).toContain(cited.file);
    expect(kept).toContain(last.file);
    // The four oldest went: three over the limit, and one to make room for the last.
    for (const file of uploads.slice(0, 4)) {
      expect(kept).not.toContain(file);
    }
    expect(validateSession(session)).toEqual([]);
  });

  test("an image sent again is kept as the newest", () => {
    const { session } = rootWithDemoSession();
    const first = stored(locate(session, "02"), RED);
    const long = new Date(Date.UTC(2020, 0, 1));
    utimesSync(join(session, "rounds/02/attachments", first.file), long, long);
    for (let index = 0; index < MAX_UNCITED_ATTACHMENTS; index += 1) {
      stored(locate(session, "02"), solidPng(8, 8, [index, 9, 0]));
    }
    expect(attachmentsIn(session)).not.toContain(first.file);
    stored(locate(session, "02"), RED);
    stored(locate(session, "02"), BLUE);
    expect(attachmentsIn(session)).toContain(first.file);
  });
});

describe("a judgment citing an image", () => {
  test("is saved when the image is in the round, with no rating and no note", () => {
    const { session } = rootWithDemoSession();
    const attachment = stored(locate(session, "02"), RED);
    const saved = putJudgments(locate(session, "02"), judgmentsCiting([attachment]));
    expect(saved.ok).toBe(true);
    expect(validateSession(session)).toEqual([]);
  });

  test("is rejected when the image is not in the round, and the judgments file is put back", () => {
    const { session } = rootWithDemoSession();
    const judgmentsPath = join(session, "rounds/02/judgments.json");
    const before = readFileSync(judgmentsPath, "utf8");
    const missing = { file: `${"0".repeat(64)}.png`, width_px: 40, height_px: 30 };
    const refused = putJudgments(locate(session, "02"), judgmentsCiting([missing]));
    expect(refused).toMatchObject({ ok: false, error: { code: "STUDIO_ATTACHMENT_MISSING" } });
    expect(readFileSync(judgmentsPath, "utf8")).toBe(before);
  });

  test.each([
    ["five images", Array.from({ length: 5 }, (_, index) => `${String(index).repeat(64)}.png`)],
    ["the same image twice", [`${"a".repeat(64)}.png`, `${"a".repeat(64)}.png`]],
    ["a name that is not a checksum", ["../round.json"]],
    ["an SVG", [`${"a".repeat(64)}.svg`]],
  ])("is rejected by the schema with %s", (_name, files) => {
    const { session } = rootWithDemoSession();
    const cited = files.map((file) => ({ file, width_px: 40, height_px: 30 }));
    const refused = putJudgments(locate(session, "02"), judgmentsCiting(cited));
    expect(refused).toMatchObject({ ok: false, error: { code: "STUDIO_SCHEMA_INVALID" } });
  });

  test("the session check reports an image whose content was changed", () => {
    const { session } = rootWithDemoSession();
    const attachment = stored(locate(session, "02"), RED);
    putJudgments(locate(session, "02"), judgmentsCiting([attachment]));
    writeFileSync(join(session, "rounds/02/attachments", attachment.file), BLUE);
    expect(validateSession(session)).toMatchObject([
      {
        code: "STUDIO_ATTACHMENT_CHANGED",
        file: "rounds/02/judgments.json",
        path: "/judgments/0/attachments/0/file",
      },
    ]);
  });

  test("a change that keeps the image's size is still reported, after the session was checked once", () => {
    const { session } = rootWithDemoSession();
    const attachment = stored(locate(session, "02"), RED);
    putJudgments(locate(session, "02"), judgmentsCiting([attachment]));
    expect(validateSession(session)).toEqual([]);
    const sameSize = solidPng(40, 30, [30, 200, 30]);
    expect(sameSize.byteLength).toBe(RED.byteLength);
    writeFileSync(join(session, "rounds/02/attachments", attachment.file), sameSize);
    expect(validateSession(session).map((issue) => issue.code)).toEqual(["STUDIO_ATTACHMENT_CHANGED"]);
    writeFileSync(join(session, "rounds/02/attachments", attachment.file), RED);
    expect(validateSession(session)).toEqual([]);
  });

  test("a session written before attachments existed is still valid", () => {
    const { session } = rootWithDemoSession();
    expect(validateSession(session)).toEqual([]);
    expect(putJudgments(locate(session, "02"), judgmentsCiting(undefined)).ok).toBe(true);
  });
});

describe("sending a round with images", () => {
  test("keeps the images its judgments cite, removes the rest, and gives the agent each one's path", () => {
    const { root, session } = rootWithDemoSession();
    const cited = stored(locate(session, "02"), RED);
    const uncited = stored(locate(session, "02"), BLUE);
    expect(attachmentsIn(session).sort()).toEqual([cited.file, uncited.file].sort());
    putJudgments(locate(session, "02"), judgmentsCiting([cited]));

    const sent = judgeRound(locate(session, "02"), { personNote: null, direction: null }, new Date(AT));
    expect(sent.ok).toBe(true);
    expect(attachmentsIn(session)).toEqual([cited.file]);
    expect(validateSession(session)).toEqual([]);

    const feedback = readFeedback(contextFor(root), "demo");
    expect(feedback).toMatchObject({
      ok: true,
      value: {
        status: "judged",
        judgments: {
          judgments: [
            {
              id: "j1",
              attachments: [{ ...cited, path: join(session, "rounds/02/attachments", cited.file) }],
            },
          ],
        },
      },
    });
  });

  test("a round with no images has no attachments folder afterwards", () => {
    const { session } = rootWithDemoSession();
    stored(locate(session, "02"), RED);
    judgeRound(locate(session, "02"), { personNote: null, direction: null }, new Date(AT));
    expect(existsSync(join(session, "rounds/02/attachments"))).toBe(false);
  });
});
