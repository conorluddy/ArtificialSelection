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

  test("how widely to explore is not a preset: only count and scope remain", () => {
    expect(presets.map((candidate) => candidate.label)).toEqual([
      "Fewer variants",
      "More variants",
      "Keep the layout",
    ]);
    expect(new Set(presets.map((candidate) => candidate.group))).toEqual(new Set(["count", "scope"]));
  });

  test("a preset goes after what the person typed, and their words are kept", () => {
    const note = toggleNotePreset("V-02 is closest.", preset("Keep the layout"), presets);
    expect(note).toBe("V-02 is closest. Keep the layout as it is and change only type and colour.");
    expect(hasNotePreset(note, preset("Keep the layout"))).toBe(true);
  });

  test("tapping a preset that is in the note takes it out again", () => {
    const added = toggleNotePreset("V-02 is closest.", preset("Keep the layout"), presets);
    expect(toggleNotePreset(added, preset("Keep the layout"), presets)).toBe("V-02 is closest.");
    expect(toggleNotePreset(preset("More variants").text, preset("More variants"), presets)).toBe("");
  });

  test("a preset replaces one that contradicts it and leaves the others", () => {
    let note = toggleNotePreset("", preset("More variants"), presets);
    note = toggleNotePreset(note, preset("Keep the layout"), presets);
    note = toggleNotePreset(note, preset("Fewer variants"), presets);
    expect(note).toBe(
      "Keep the layout as it is and change only type and colour. For the next round, make 3 variants.",
    );
  });

  test("a sentence from an old breadth preset is ordinary text: no preset finds it or takes it out", () => {
    const old = "For the next round, explore new directions rather than refining these.";
    expect(presets.some((candidate) => hasNotePreset(old, candidate))).toBe(false);
    expect(toggleNotePreset(old, preset("More variants"), presets)).toBe(
      `${old} For the next round, make 8 variants.`,
    );
  });
});
