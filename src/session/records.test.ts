import { describe, expect, test } from "vitest";
import { DEFAULT_CATEGORIES, SESSION_SCHEMA_VERSION } from "./contract.js";
import { categoriesRecordSchema, judgmentsRecordSchema, roundRecordSchema } from "./records.js";

const category = (id: string, name: string) => ({ id, name, guidance: "", archived: false });
const list = (...categories: unknown[]) => ({ schema_version: SESSION_SCHEMA_VERSION, categories });

describe("the category list", () => {
  test("the default list is a valid list", () => {
    const defaults = DEFAULT_CATEGORIES.map((entry) => ({ ...entry, archived: false }));
    expect(categoriesRecordSchema.safeParse(list(...defaults)).success).toBe(true);
  });

  test("an empty list and a 1.0.0 version are accepted", () => {
    expect(categoriesRecordSchema.safeParse({ schema_version: "1.0.0", categories: [] }).success).toBe(true);
  });

  test("a repeated ID is refused", () => {
    const parsed = categoriesRecordSchema.safeParse(list(category("a", "One"), category("a", "Two")));
    expect(parsed.error?.issues[0]?.message).toMatch(/IDs must not repeat/);
  });

  test("a repeated name is refused, whatever its case or surrounding space", () => {
    const parsed = categoriesRecordSchema.safeParse(list(category("a", "Colour"), category("b", " colour ")));
    expect(parsed.error?.issues[0]?.message).toMatch(/must not repeat, whatever their case/);
  });

  test("an archived category may share a name with one in use", () => {
    const archived = { ...category("a", "Colour"), archived: true };
    expect(categoriesRecordSchema.safeParse(list(archived, category("b", "Colour"))).success).toBe(true);
  });

  test("an unknown field, an empty name and a 2.x version are refused", () => {
    expect(categoriesRecordSchema.safeParse(list({ ...category("a", "One"), order: 1 })).success).toBe(false);
    expect(categoriesRecordSchema.safeParse(list(category("a", ""))).success).toBe(false);
    expect(categoriesRecordSchema.safeParse({ schema_version: "2.0.0", categories: [] }).success).toBe(false);
  });
});

describe("a judged round's direction", () => {
  const judged = {
    schema_version: "1.1.0",
    number: 1,
    status: "judged",
    max_variants: 6,
    variant_count: 3,
    summary: "Three layouts.",
    created_at: "2026-12-01T09:05:00.000Z",
    ready_at: "2026-12-01T09:12:00.000Z",
    judged_at: "2026-12-01T10:00:00.000Z",
    person_note: "For the next round, explore new directions rather than refining these.",
  };

  test("a round judged at 1.1.0, without the field, is still valid", () => {
    const parsed = roundRecordSchema.safeParse(judged);
    expect(parsed.success).toBe(true);
    expect(parsed.data).not.toHaveProperty("next_direction");
  });

  test("each of the four directions and null are accepted", () => {
    for (const next_direction of ["wild", "explore", "refine", "polish", null]) {
      expect(roundRecordSchema.safeParse({ ...judged, next_direction }).success).toBe(true);
    }
  });

  test("any other value is refused, and so is a direction on a round that is not judged", () => {
    expect(roundRecordSchema.safeParse({ ...judged, next_direction: "wider" }).success).toBe(false);
    const { judged_at: _judgedAt, person_note: _personNote, ...ready } = judged;
    expect(roundRecordSchema.safeParse({ ...ready, status: "ready" }).success).toBe(true);
    expect(roundRecordSchema.safeParse({ ...ready, status: "ready", next_direction: "wild" }).success).toBe(
      false,
    );
  });
});

describe("flags on whole variants", () => {
  const judgments = { schema_version: "1.2.0", round: 1, locked: false, regions: [], judgments: [] };

  test("a judgments file written before 1.3.0, without flags, is still valid", () => {
    const parsed = judgmentsRecordSchema.safeParse(judgments);
    expect(parsed.success).toBe(true);
    expect(parsed.data).not.toHaveProperty("flags");
  });

  test("an empty list, a pick and a reject are accepted", () => {
    expect(judgmentsRecordSchema.safeParse({ ...judgments, flags: [] }).success).toBe(true);
    const flags = [
      { variant_id: "v01", flag: "pick" },
      { variant_id: "v02", flag: "reject" },
    ];
    expect(judgmentsRecordSchema.safeParse({ ...judgments, flags }).success).toBe(true);
  });

  test("a stored 'none', another word and an extra field are refused", () => {
    for (const flag of [
      { variant_id: "v01", flag: "none" },
      { variant_id: "v01", flag: "maybe" },
    ]) {
      expect(judgmentsRecordSchema.safeParse({ ...judgments, flags: [flag] }).success).toBe(false);
    }
    const noted = { variant_id: "v01", flag: "pick", note: "Why" };
    expect(judgmentsRecordSchema.safeParse({ ...judgments, flags: [noted] }).success).toBe(false);
  });
});
