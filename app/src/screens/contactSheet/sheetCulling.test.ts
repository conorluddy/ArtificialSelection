import { describe, expect, test } from "vitest";
import { asId, type RoundId, type VariantId } from "../../domain/ids";
import type { Variant, VariantFlag } from "../../domain/studio.types";
import { currentVariantAmong, neighbourOf, variantsByFilter } from "./sheetCulling";

const variant = (number: number): Variant => ({
  id: asId<VariantId>(`01-v${number}`),
  roundId: asId<RoundId>("01"),
  number,
  artwork: { imageUrl: "" },
  tool: "test",
});
const variants = [1, 2, 3, 4, 5, 6, 7].map(variant);
const numbers = (list: readonly Variant[]) => list.map((entry) => entry.number);
const at = (number: number) => {
  const found = variants[number - 1];
  if (!found) {
    throw new Error(`No variant ${number}.`);
  }
  return found;
};

describe("the sheet's filters", () => {
  const flags = new Map<VariantId, VariantFlag>([
    [at(1).id, "pick"],
    [at(2).id, "reject"],
    [at(5).id, "pick"],
  ]);
  const marks = new Map<VariantId, number>([
    [at(2).id, 1],
    [at(3).id, 2],
  ]);

  test("each filter shows its variants in sheet order, and a marked variant with no flag is unflagged", () => {
    const shown = variantsByFilter(variants, flags, marks);
    expect(numbers(shown.all)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(numbers(shown.picked)).toEqual([1, 5]);
    expect(numbers(shown.rejected)).toEqual([2]);
    expect(numbers(shown.unflagged)).toEqual([3, 4, 6, 7]);
    expect(numbers(shown.marked)).toEqual([2, 3]);
  });
});

describe("the current variant", () => {
  test("is the first shown until the person moves, and nothing when nothing is shown", () => {
    expect(currentVariantAmong(variants, null)?.number).toBe(1);
    expect(currentVariantAmong([], null)).toBeNull();
    expect(currentVariantAmong([], 3)).toBeNull();
  });

  test("stays where it is while it is shown", () => {
    expect(currentVariantAmong(variants, 4)?.number).toBe(4);
  });

  test("when it leaves the view the next shown one takes over, or the previous one at the end", () => {
    const withoutFour = variants.filter((entry) => entry.number !== 4);
    expect(currentVariantAmong(withoutFour, 4)?.number).toBe(5);
    const withoutSeven = variants.filter((entry) => entry.number !== 7);
    expect(currentVariantAmong(withoutSeven, 7)?.number).toBe(6);
  });
});

describe("arrow keys on a grid three wide", () => {
  const move = (from: number, direction: Parameters<typeof neighbourOf>[2]) =>
    neighbourOf(variants, at(from), direction, 3)?.number ?? null;

  test("left and right follow reading order across row ends", () => {
    expect(move(2, "right")).toBe(3);
    expect(move(3, "right")).toBe(4);
    expect(move(4, "left")).toBe(3);
  });

  test("up and down move one row", () => {
    expect(move(2, "down")).toBe(5);
    expect(move(5, "up")).toBe(2);
  });

  test("nothing lies past either end, or below a short last row", () => {
    expect(move(1, "left")).toBeNull();
    expect(move(7, "right")).toBeNull();
    expect(move(2, "up")).toBeNull();
    expect(move(5, "down")).toBeNull();
  });

  test("only shown variants can be reached", () => {
    const shown = [at(1), at(4), at(6)];
    expect(neighbourOf(shown, at(1), "right", 3)?.number).toBe(4);
    expect(neighbourOf(shown, at(2), "right", 3)).toBeNull();
  });
});
