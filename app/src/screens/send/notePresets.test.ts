import { describe, expect, test } from "vitest";
import { hasNotePreset, notePresetsFor, toggleNotePreset } from "./notePresets";

const presets = notePresetsFor(8);
const preset = (label: string) => {
  const found = presets.find((candidate) => candidate.label === label);
  if (!found) {
    throw new Error(`No preset ${label}.`);
  }
  return found;
};

describe("round note presets", () => {
  test("the variant counts stay inside the session's limit", () => {
    expect(preset("More variants").text).toBe("For the next round, make 8 variants.");
    expect(preset("Fewer variants").text).toBe("For the next round, make 3 variants.");
    const small = notePresetsFor(2);
    expect(small.find((candidate) => candidate.label === "Fewer variants")?.text).toContain(
      "make 1 variant.",
    );
    expect(small.find((candidate) => candidate.label === "More variants")?.text).toContain("2 variants");
    expect(notePresetsFor(1).some((candidate) => candidate.label === "Fewer variants")).toBe(false);
  });

  test("a preset goes after what the person typed, and their words are kept", () => {
    const note = toggleNotePreset("V-02 is closest.", preset("Go wider"), presets);
    expect(note).toBe(
      "V-02 is closest. For the next round, explore new directions rather than refining these.",
    );
    expect(hasNotePreset(note, preset("Go wider"))).toBe(true);
  });

  test("tapping a preset that is in the note takes it out again", () => {
    const added = toggleNotePreset("V-02 is closest.", preset("Keep the layout"), presets);
    expect(toggleNotePreset(added, preset("Keep the layout"), presets)).toBe("V-02 is closest.");
    expect(toggleNotePreset(preset("Go wider").text, preset("Go wider"), presets)).toBe("");
  });

  test("a preset replaces one that contradicts it and leaves the others", () => {
    let note = toggleNotePreset("", preset("Go wider"), presets);
    note = toggleNotePreset(note, preset("More variants"), presets);
    note = toggleNotePreset(note, preset("Narrow down"), presets);
    note = toggleNotePreset(note, preset("Fewer variants"), presets);
    expect(note).toBe(
      "For the next round, refine only what I rated well; no new directions. For the next round, make 3 variants.",
    );
  });
});
