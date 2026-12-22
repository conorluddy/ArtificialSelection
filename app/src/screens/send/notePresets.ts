// Sentences a person can tap into the round note instead of typing them. Each one names something the agent
// decides between rounds (how many variants, how wide to go), so the note says it in words the agent acts on.
// A preset is only text in the note: nothing else is stored or sent.

// === TYPES ===

export interface NotePreset {
  label: string;
  /** The sentence added to the note. */
  text: string;
  /** Presets in one group contradict each other, so choosing one takes the others out of the note. */
  group: "breadth" | "count" | "scope";
}

// === PUBLIC API ===

/** The presets for a session whose rounds hold at most `maxVariants` variants; the counts stay inside that limit. */
export function notePresetsFor(maxVariants: number): readonly NotePreset[] {
  const fewerCount = Math.min(FEWER_VARIANT_COUNT, maxVariants - 1);
  return [
    {
      label: "Go wider",
      text: "For the next round, explore new directions rather than refining these.",
      group: "breadth",
    },
    {
      label: "Narrow down",
      text: "For the next round, refine only what I rated well; no new directions.",
      group: "breadth",
    },
    { label: "Nearly there", text: "This is close. Make small refinements only.", group: "breadth" },
    ...(fewerCount >= 1
      ? [
          {
            label: "Fewer variants",
            text: `For the next round, make ${variantCount(fewerCount)}.`,
            group: "count" as const,
          },
        ]
      : []),
    {
      label: "More variants",
      text: `For the next round, make ${variantCount(maxVariants)}.`,
      group: "count",
    },
    {
      label: "Keep the layout",
      text: "Keep the layout as it is and change only type and colour.",
      group: "scope",
    },
  ];
}

export function hasNotePreset(note: string, preset: NotePreset): boolean {
  return note.includes(preset.text);
}

/**
 * Adds the preset's sentence to the end of the note, first taking out any other preset of its group. A preset
 * already in the note is taken out instead. Whatever else the person typed is kept.
 */
export function toggleNotePreset(note: string, preset: NotePreset, presets: readonly NotePreset[]): string {
  const isRemoving = hasNotePreset(note, preset);
  const withoutGroup = presets
    .filter((other) => other.group === preset.group)
    .reduce((text, other) => text.replace(other.text, ""), note)
    .replace(/ {2,}/g, " ")
    .trim();
  if (isRemoving) {
    return withoutGroup;
  }
  return withoutGroup === "" ? preset.text : `${withoutGroup} ${preset.text}`;
}

// === PRIVATE HELPERS ===

const FEWER_VARIANT_COUNT = 3;

function variantCount(count: number): string {
  return `${count} ${count === 1 ? "variant" : "variants"}`;
}
