import { describe, expect, test } from "vitest";
import { DEFAULT_CATEGORIES, SESSION_SCHEMA_VERSION } from "./contract.js";
import { categoriesRecordSchema, roundRecordSchema } from "./records.js";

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
