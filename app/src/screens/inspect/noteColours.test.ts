import { describe, expect, test } from "vitest";
import { insertNoteColour, splitNoteColours } from "./noteColours";

describe("splitNoteColours", () => {
  test("a note without a hex code is one run of text", () => {
    expect(splitNoteColours("Try a warmer red")).toEqual([{ text: "Try a warmer red", colour: null }]);
  });

  test("each hex code is its own segment, in order, and the segments join back into the note", () => {
    const note = "From #1E4FBF to #ff8800, not grey";
    const segments = splitNoteColours(note);
    expect(segments).toEqual([
      { text: "From ", colour: null },
      { text: "#1E4FBF", colour: "#1E4FBF" },
      { text: " to ", colour: null },
      { text: "#ff8800", colour: "#ff8800" },
      { text: ", not grey", colour: null },
    ]);
    expect(segments.map((segment) => segment.text).join("")).toBe(note);
  });

  test.each(["#123", "#1E4FBF80", "#12345G", "#1E4FBFx", "1E4FBF"])("%s is not a colour", (text) => {
    expect(splitNoteColours(text)).toEqual([{ text, colour: null }]);
  });

  test("an empty note has no segments", () => {
    expect(splitNoteColours("")).toEqual([]);
  });
});

describe("insertNoteColour", () => {
  test("the colour goes at the cursor, in capitals, set off from the words around it", () => {
    expect(insertNoteColour("Make itblue", "#1e4fbf", { start: 7, end: 7 }, 600)).toEqual({
      note: "Make it #1E4FBF blue",
      start: 8,
      end: 15,
    });
  });

  test("the colour replaces the selection and adds no space beside one that is there", () => {
    expect(insertNoteColour("Use #000000 here", "#ff8800", { start: 4, end: 11 }, 600)?.note).toBe(
      "Use #FF8800 here",
    );
  });

  test("an empty note becomes the colour alone", () => {
    expect(insertNoteColour("", "#ff8800", { start: 0, end: 0 }, 600)?.note).toBe("#FF8800");
  });

  test("a note with no room left is not changed", () => {
    expect(insertNoteColour("x".repeat(598), "#ff8800", { start: 598, end: 598 }, 600)).toBeUndefined();
  });
});
