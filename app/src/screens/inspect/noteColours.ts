// Exact colours in a note. A colour is plain text in the note, a six-digit hex code such as #1E4FBF, so the
// session contract has no field for it; these find the codes so the page can show each one's colour beside it.

// === TYPES ===

/** A run of a note: plain text, or a hex code with `colour` set to that code. */
export interface NoteSegment {
  text: string;
  colour: string | null;
}

// === PUBLIC API ===

/** Six hex digits after #, not followed by another letter or digit: #1E4FBF, but not #1E4FBF80 or #123. */
const HEX_COLOUR_PATTERN = /#[0-9a-fA-F]{6}(?![0-9a-zA-Z])/g;

/** The note cut into text and hex codes, in order. Joined back together, the segments are the note. */
export function splitNoteColours(note: string): NoteSegment[] {
  const segments: NoteSegment[] = [];
  let textStart = 0;
  for (const match of note.matchAll(HEX_COLOUR_PATTERN)) {
    if (match.index > textStart) {
      segments.push({ text: note.slice(textStart, match.index), colour: null });
    }
    segments.push({ text: match[0], colour: match[0] });
    textStart = match.index + match[0].length;
  }
  if (textStart < note.length) {
    segments.push({ text: note.slice(textStart), colour: null });
  }
  return segments;
}

/**
 * The note with `colour` put in place of the selection, set off by a space from a word on either side, and where
 * the cursor belongs afterwards. Undefined when the result would be longer than `maxLength`.
 */
export function insertNoteColour(
  note: string,
  colour: string,
  selection: { start: number; end: number },
  maxLength: number,
): { note: string; start: number; end: number } | undefined {
  const before = note.slice(0, selection.start);
  const after = note.slice(selection.end);
  const lead = before === "" || /\s$/.test(before) ? "" : " ";
  const trail = after === "" || /^\s/.test(after) ? "" : " ";
  const inserted = `${before}${lead}${colour.toUpperCase()}${trail}${after}`;
  const start = before.length + lead.length;
  return inserted.length > maxLength ? undefined : { note: inserted, start, end: start + colour.length };
}
