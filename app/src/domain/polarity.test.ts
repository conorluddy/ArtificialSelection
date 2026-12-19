import { describe, expect, test } from "vitest";
import { polarityOf } from "./polarity";

describe("polarityOf", () => {
  test("maps every rating to its meaning", () => {
    expect([0, 1, 2, 3, 4, 5].map((rating) => polarityOf(rating as 0 | 1 | 2 | 3 | 4 | 5))).toEqual([
      "unrated",
      "negative",
      "negative",
      "neutral",
      "positive",
      "positive",
    ]);
  });
});
