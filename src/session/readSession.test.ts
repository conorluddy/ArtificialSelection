import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { readSession, validateSession } from "./readSession.js";
import { DEMO_FIXTURE_DIRECTORY, editJson, rootWithDemoSession } from "./testing.js";

function codes(session: string): string[] {
  return validateSession(session).map((issue) => issue.code);
}

type Damage = (session: string) => void;
type Row = Record<string, unknown>;

describe("session validation", () => {
  test("the fixture session passes", () => {
    expect(validateSession(DEMO_FIXTURE_DIRECTORY)).toEqual([]);
  });

  test("a 1.0.0 folder with no categories file is valid and has no category list", () => {
    expect(existsSync(join(DEMO_FIXTURE_DIRECTORY, "categories.json"))).toBe(false);
    const { session, issues } = readSession(DEMO_FIXTURE_DIRECTORY);
    expect(session.brief?.schema_version).toBe("1.0.0");
    expect(session.categories).toBeUndefined();
    expect(issues).toEqual([]);
  });

  test("a valid session loads with every document present", () => {
    const { session } = readSession(DEMO_FIXTURE_DIRECTORY);
    expect(session.brief?.title).toBe("Poster study");
    expect(
      session.rounds.map((round) => [round.directory, round.round?.status, round.variants.length]),
    ).toEqual([
      ["01", "judged", 3],
      ["02", "ready", 2],
    ]);
  });

  test("every issue is actionable: code, message, retryable and a suggestion", () => {
    const { session } = rootWithDemoSession();
    rmSync(join(session, "rounds/02/variants/v01.png"));
    const [issue] = validateSession(session);
    expect(issue).toMatchObject({
      code: "STUDIO_VARIANT_IMAGE",
      retryable: false,
      file: "rounds/02/variants/v01.json",
      path: "/image",
    });
    expect(issue?.suggestion).toBeTruthy();
  });

  test("a schema problem names the file and the field", () => {
    const { session } = rootWithDemoSession();
    editJson(join(session, "rounds/01/judgments.json"), (d) => {
      ((d.judgments as Row[])[0] as Row).rating = 6;
    });
    expect(validateSession(session)[0]).toMatchObject({
      code: "STUDIO_SCHEMA_INVALID",
      file: "rounds/01/judgments.json",
      path: "/judgments/0/rating",
    });
  });

  test("a field the contract does not know is refused, not carried", () => {
    const { session } = rootWithDemoSession();
    editJson(join(session, "brief.json"), (d) => {
      d.safe_zone = "tiktok";
    });
    expect(codes(session)).toContain("STUDIO_SCHEMA_INVALID");
  });

  test.each<[string, Damage]>([
    [
      "a link that points nowhere among the variants",
      (s) => symlinkSync(join(s, "gone.png"), join(s, "rounds/02/variants/ghost.png")),
    ],
    [
      "a link that points nowhere among the references",
      (s) => symlinkSync(join(s, "gone.png"), join(s, "references/ghost.png")),
    ],
    [
      "a file where the rounds folder belongs",
      (s) => {
        rmSync(join(s, "rounds"), { recursive: true });
        writeFileSync(join(s, "rounds"), "x");
      },
    ],
    [
      "a file where a variants folder belongs",
      (s) => {
        rmSync(join(s, "rounds/02/variants"), { recursive: true });
        writeFileSync(join(s, "rounds/02/variants"), "x");
      },
    ],
    ["a folder named like a variant record", (s) => mkdirSync(join(s, "rounds/02/variants/v09.json"))],
    [
      "a folder where the brief belongs",
      (s) => {
        rmSync(join(s, "brief.json"));
        mkdirSync(join(s, "brief.json"));
      },
    ],
  ])("a folder in an odd state is reported, never thrown: %s", (_scenario, damage) => {
    const { session } = rootWithDemoSession();
    damage(session);
    expect(() => validateSession(session)).not.toThrow();
    for (const issue of validateSession(session)) {
      expect(issue).toMatchObject({ code: expect.stringMatching(/^STUDIO_/), message: expect.any(String) });
    }
  });

  test.each<[string, string, Damage]>([
    [
      "STUDIO_SCHEMA_INVALID",
      "a round with an unknown status",
      (s) =>
        editJson(join(s, "rounds/02/round.json"), (d) => {
          d.status = "done";
        }),
    ],
    [
      "STUDIO_SCHEMA_INVALID",
      "a ready round without a summary",
      (s) =>
        editJson(join(s, "rounds/02/round.json"), (d) => {
          d.summary = null;
        }),
    ],
    [
      "STUDIO_SCHEMA_INVALID",
      "a judged round without judged_at",
      (s) =>
        editJson(join(s, "rounds/01/round.json"), (d) => {
          delete d.judged_at;
        }),
    ],
    ["STUDIO_SCHEMA_INVALID", "unparseable JSON", (s) => writeFileSync(join(s, "brief.json"), "{")],
    ["STUDIO_SESSION_ID", "a session folder with an invalid name", () => undefined],
    ["STUDIO_BRIEF_MISSING", "a missing brief", (s) => rmSync(join(s, "brief.json"))],
    [
      "STUDIO_REFERENCE_MISSING",
      "a missing reference file",
      (s) => rmSync(join(s, "references/palette-swatch.png")),
    ],
    [
      "STUDIO_REFERENCE_CHANGED",
      "a changed reference file",
      (s) => writeFileSync(join(s, "references/palette-swatch.png"), "changed"),
    ],
    [
      "STUDIO_REFERENCE_DUPLICATE",
      "a duplicated reference ID",
      (s) =>
        editJson(join(s, "references/references.json"), (d) => {
          const list = d.references as unknown[];
          list.push(list[0]);
        }),
    ],
    [
      "STUDIO_ROUND_MISSING",
      "a round folder without round.json",
      (s) => rmSync(join(s, "rounds/02/round.json")),
    ],
    [
      "STUDIO_ROUND_SEQUENCE",
      "a gap in round folders",
      (s) => cpSync(join(s, "rounds/02"), join(s, "rounds/04"), { recursive: true }),
    ],
    [
      "STUDIO_ROUND_SEQUENCE",
      "a round folder that is not two digits",
      (s) => mkdirSync(join(s, "rounds/draft")),
    ],
    [
      "STUDIO_ROUND_NUMBER",
      "a round number that does not match its folder",
      (s) =>
        editJson(join(s, "rounds/02/round.json"), (d) => {
          d.number = 3;
        }),
    ],
    [
      "STUDIO_ROUND_OPEN",
      "an earlier round that is not judged",
      (s) =>
        editJson(join(s, "rounds/01/round.json"), (d) => {
          d.status = "ready";
          delete d.judged_at;
          delete d.person_note;
        }),
    ],
    [
      "STUDIO_ROUND_LIMIT",
      "a round limit above the brief's",
      (s) =>
        editJson(join(s, "rounds/02/round.json"), (d) => {
          d.max_variants = 20;
        }),
    ],
    [
      "STUDIO_ROUND_LIMIT",
      "more variants than the round allows",
      (s) =>
        editJson(join(s, "rounds/02/round.json"), (d) => {
          d.max_variants = 1;
        }),
    ],
    [
      "STUDIO_VARIANT_COUNT",
      "a variant count that does not match the files",
      (s) =>
        editJson(join(s, "rounds/02/round.json"), (d) => {
          d.variant_count = 3;
        }),
    ],
    [
      "STUDIO_VARIANT_ID",
      "a variant ID that does not match its file",
      (s) =>
        editJson(join(s, "rounds/02/variants/v02.json"), (d) => {
          d.id = "v09";
        }),
    ],
    [
      "STUDIO_VARIANT_NUMBER",
      "two variants at the same position",
      (s) =>
        editJson(join(s, "rounds/02/variants/v02.json"), (d) => {
          d.number = 1;
        }),
    ],
    [
      "STUDIO_VARIANT_IMAGE",
      "a variant whose image is missing",
      (s) => rmSync(join(s, "rounds/02/variants/v02.png")),
    ],
    [
      "STUDIO_VARIANT_RESPONDS_TO",
      "a variant responding to an unknown judgment",
      (s) =>
        editJson(join(s, "rounds/02/variants/v01.json"), (d) => {
          d.responds_to = ["j-99"];
        }),
    ],
    [
      "STUDIO_JUDGMENTS_ROUND",
      "judgments filed under the wrong round",
      (s) =>
        editJson(join(s, "rounds/02/judgments.json"), (d) => {
          d.round = 1;
        }),
    ],
    [
      "STUDIO_JUDGMENTS_EARLY",
      "judgments on a round still rendering",
      (s) =>
        editJson(join(s, "rounds/02/round.json"), (d) => {
          d.status = "rendering";
          delete d.ready_at;
        }),
    ],
    [
      "STUDIO_JUDGMENTS_LOCK",
      "a judged round with unlocked judgments",
      (s) =>
        editJson(join(s, "rounds/01/judgments.json"), (d) => {
          d.locked = false;
        }),
    ],
    [
      "STUDIO_JUDGMENTS_LOCK",
      "a ready round with locked judgments",
      (s) =>
        editJson(join(s, "rounds/02/judgments.json"), (d) => {
          d.locked = true;
        }),
    ],
    [
      "STUDIO_JUDGMENTS_LOCK",
      "a judged round with no judgments file",
      (s) => rmSync(join(s, "rounds/01/judgments.json")),
    ],
    [
      "STUDIO_JUDGMENTS_REFERENCE",
      "a region on a variant not in the round",
      (s) =>
        editJson(join(s, "rounds/01/judgments.json"), (d) => {
          ((d.regions as Row[])[0] as Row).variant_id = "v09";
        }),
    ],
    [
      "STUDIO_JUDGMENTS_REFERENCE",
      "a flag on a variant not in the round",
      (s) =>
        editJson(join(s, "rounds/01/judgments.json"), (d) => {
          d.flags = [{ variant_id: "v09", flag: "reject" }];
        }),
    ],
    [
      "STUDIO_JUDGMENTS_DUPLICATE",
      "two flags on one variant",
      (s) =>
        editJson(join(s, "rounds/01/judgments.json"), (d) => {
          d.flags = [
            { variant_id: "v01", flag: "pick" },
            { variant_id: "v01", flag: "reject" },
          ];
        }),
    ],
    [
      "STUDIO_JUDGMENTS_DUPLICATE",
      "a duplicated judgment ID",
      (s) =>
        editJson(join(s, "rounds/01/judgments.json"), (d) => {
          const list = d.judgments as unknown[];
          list.push(list[0]);
        }),
    ],
  ])("%s: %s", (code, _scenario, damage) => {
    const { session } = rootWithDemoSession(code === "STUDIO_SESSION_ID" ? "Bad Name" : "demo");
    damage(session);
    expect(codes(session)).toContain(code);
  });
});
