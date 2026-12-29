import { type RoundDirection, roundDirectionFor } from "../session/contract.js";

// What the agent is told, and when. There is no skill: the procedure reaches the agent through the server's
// instructions (always in context, so short), each tool's description (what it is for and when to call it) and
// the results of the tools where a decision is about to be made.

// === SERVER INSTRUCTIONS ===

export const SERVER_INSTRUCTIONS = `Artificial Selection is a review surface for static designs (posters, cards, title stills). You render image variants with your own tools; the person judges them on a local web page; you read their judgments and render the next round. It renders nothing itself. Stills only: if the brief needs motion, say so and stop.

The loop:
1. open_session with a session name and a brief (title, direction, required_copy, canvas). It returns the review URL. Call it with only the name to reopen a session.
2. add_reference for every image file the person has shown you in this conversation so far, each with their own words about it as the note. If something they showed is not a file you can add, tell them, and point them to the review page, where they can drop or paste it. Read the references before choosing a look. The person can also add, change and retire references on the review page at any time: start_round returns every one in use, and get_feedback what changed.
3. start_round. It returns the folder for this round's images and how many to make.
4. Render each variant at exactly the canvas size, with the required copy verbatim, then add_variant for each.
5. Look at every variant at full size, fix what fails, then ready_round with a summary of what changed and why.
6. Give the person the review URL and ask them to judge and press "Send to agent". Do not guess their taste while you wait.
7. get_feedback. It returns "pending" until they send the round; call it again, or wait for them to tell you.
8. start_round again and act on the judgments. Stop when the person says they are done, and name the variant they chose by round and id.

Everything is kept in the session folder. Write images into a round's variants folder; leave every other file to these tools. open_session and start_round return the person's categories: what they look at, in their words. Design towards each one's guidance, and never edit categories.json.`;

// === TOOL DESCRIPTIONS ===

export const TOOL_DESCRIPTIONS = {
  open_session:
    "Create a design session from a brief, or reopen an existing one by name. Call this first: when the person wants design directions for a brief, or wants to continue an earlier session. Returns the session folder, the review URL to give the person, the person's categories and where the session stands. Safe to repeat: the same name and brief change nothing; a different brief for an existing name is refused. Straight after it, add every image file the person has already shown you with add_reference.",
  add_reference:
    "Copy a reference file the person gave you (a logo, a palette, an example they like) into the session. role is `fixed` when it must appear unaltered in every variant, `guide` when it only steers the look. note is the person's own words about it, verbatim; never put your own observations there. Call it again with the same file to record their note later. A note or role the person set on the review page is kept, and a reference they retired stays retired: the result says so in `kept`. A path that is a variant's image is recorded as that variant. Ask the person for a missing reference rather than inventing one.",
  start_round:
    "Open the next round for rendering. Call it after open_session for the first round, and after get_feedback returns judgments for each later round. Returns the folder to write this round's images into, the canvas size, the limit on variants, the person's categories with their guidance as it stands now, references (every reference in use with its path, role, note and whether it is new, changed or unchanged since the last round; the person can add and change them on the review page), references_retired, and previous_direction: how widely the person asked this round to explore (wild, explore, refine or polish), or null when they chose nothing. Refused until the previous round has been judged.",
  add_variant:
    "Register one rendered image as a variant of the round you are rendering. Call it once per image, as each is finished: the person sees it appear. The image must be a PNG, JPEG or WebP at exactly the brief's canvas size; one outside the round's folder is copied in. Record how it was made (tool, settings, seed) and, from round two on, the IDs of the judgments it responds to. Pass an existing id to replace a variant you re-rendered.",
  ready_round:
    "Finish the round and hand it to the person. Call it once every variant is added and you have looked at each at full size. summary says what changed since the last round, why, and why this many variants; the person reads it beside the designs, so write short paragraphs with a line break between them, one per point. Validates the whole round; if it reports problems, fix them and call it again.",
  get_feedback:
    "Read the person's judgments on the latest round. Call it after ready_round and after telling the person the review URL. Waits up to wait_seconds for them to press Send to agent, then returns either their judgments with a crop of each marked region and the path of each image they attached to a note, flags (the whole designs they picked or rejected), next_direction (how widely they asked the next round to explore, or null), references_changed (the references they added, changed or retired while the round was open) and how to act on them, or status `pending`. Pending is normal: call again, or stop and wait for the person to say they have sent it.",
  list_sessions:
    "List the design sessions under this server's root, newest first, with each one's latest round and its status. Use it when the person refers to an earlier session, or to find a name to reopen.",
} as const;

// === GUIDANCE RETURNED WITH RESULTS ===

/** How to make variants that can be remade and read. Method only: the choice of renderer is the agent's. */
const RENDERING_METHOD = `Making the variants:
- Vary the method, not only the settings. In a wide round, make variants in genuinely different ways: drawn as vector shapes, set as a typeset page, laid out as a page and captured, generated by a procedure, an image given a treatment. Different methods give different looks.
- Use fonts you can name and keep. Load type from a font file whose licence allows it, not from whatever is installed on this machine. Record family, weight and source in settings. If you fall back to an installed font, say so in settings.
- Measure text before you render. Work out the width of each line in its font and size, and make it fit its space with margin, by wrapping or sizing on purpose.
- Render at the canvas size. Do not scale an image up or down to fit afterwards.
- Keep the source. Save what produced each image beside it in the variants folder under the variant's id, and fix any randomness with a seed recorded in seed.
- Use only assets you can account for. Record where each image, icon or texture came from and its licence in settings.`;

const REFINE_FROM_SOURCE =
  "When a variant refines an earlier one, start from that variant's saved source and change it; do not redraw it from nothing.";

/** How to treat references the person added, changed or retired on the review page during a session. */
const REFERENCE_CHANGES = `Open every reference that is new or changed before you render. A reference added during the session ranks with those given at the start, and its note is the person's own words. A role that changed applies from this round: fixed appears unaltered in every variant, guide only steers the look. A retired reference is no longer followed: stop drawing on it, and do not add it again.`;

/** With add_reference, when something the request asked for was left as the person set it. */
export function keptReferenceGuidance(kept: readonly string[]): string {
  return `Left as the person set it on the review page:\n${kept.map((line) => `- ${line}`).join("\n")}\nFollow the reference as returned here. If the person has since told you something different, ask them to change it on the review page.`;
}

/**
 * With start_round: how many variants to make, how to make them, and what to check before ready_round.
 * `references.hasChanges` is a later round whose references are not all as they were when the last one started.
 */
export function roundGuidance(
  round: number,
  maxVariants: number,
  direction: RoundDirection | null,
  references: { hasChanges: boolean } = { hasChanges: false },
): string {
  const method = round === 1 ? RENDERING_METHOD : `${RENDERING_METHOD}\n${REFINE_FROM_SOURCE}`;
  const referenceChanges = references.hasChanges
    ? `\n\nThe references changed since the last round: see state on each entry of references, and references_retired. ${REFERENCE_CHANGES}`
    : "";
  return `${breadthAdvice(round, maxVariants, direction)}${referenceChanges}

${method}

Before ready_round, look at every variant at full size, not as a contact sheet: thumbnails hide overlapping labels and clipped text. Check that each line of required copy is present, exact and legible, that nothing overlaps by accident, and that nothing is clipped at the edges. Re-render what fails and add it again under the same id.`;
}

/**
 * With get_feedback, when the round is judged: how to turn judgments into the next round. `hasNothingToCorrect`
 * is a round sent with no round note and no judgment.
 */
export function feedbackGuidance(input: {
  direction: RoundDirection | null;
  hasNothingToCorrect: boolean;
  /** The person added, changed or retired a reference while the round was open. */
  hasReferenceChanges?: boolean;
}): string {
  const { direction, hasNothingToCorrect, hasReferenceChanges = false } = input;
  const unsteered = direction
    ? "the direction decides what happens to these."
    : "Spend the round's exploratory variants here, on new directions with an empty responds_to.";
  const rules = `Acting on these judgments in the next round:
- Act on every note, whether or not its judgment carries a rating. A note says what the person wants changed or kept in that region: do it, and cite the judgment's id in that variant's responds_to. Rated 0 means a note with no rating, not a judgment to pass over.
- A judgment may carry attachments: images the person put beside its note, each with the path of the file. Open every one before acting on that judgment. It is their reference for that region under that judgment's category: "more like this" for the aspect the category and the note name, not for everything in the picture. Draw on it; do not copy it or paste it into the design. It ranks with the note it sits beside, and where the two disagree the note's words win. A judgment with images and no note still asks for a change: move that region towards them.
- A hex colour code in a note (#1E4FBF) is an exact value the person chose. Use it as written; do not swap it for a near colour from your palette.
- Rated 4 or 5: keep that choice (layout, type, palette) and vary one thing around it. Cite the judgment's id in that variant's responds_to.
- Rated 1 or 2: change what the note or category names, and do not carry that trait forward. Cite the id.
- flags lists the whole designs the person picked or rejected, by variant_id. reject: do not continue that design as a whole. pick: it is worth continuing. A judgment on a region of either still applies to that region, so a rejected design can hold a detail to keep and a picked one a detail to fix.
- A variant in unjudged_variants has no flag and no mark. The person said nothing about it, which is not a rejection.
- Rated 3 with no note, or not judged at all: no steer either way; ${unsteered}
- Look before you act. crops gives, for each region, the path of an image of what the person marked, with some of its surroundings. Open the crop for a judgment's region before changing anything, so you change the detail they meant. A region listed in crops_missing has no crop, and says why: open that variant's image at the region's rect instead.
- A judgment belongs to its region. Change that part (the headline, the logo, the background) and leave the rest of that variant's approach alone. A category carries guidance; follow it.
- What outranks what: person_note (the person's note on the whole round), the fixed references and the required copy outrank the direction (next_direction) when one was sent, and the direction outranks your reading of the ratings.
- If the same trait is liked in one place and disliked in another, resolve it region by region and say so in the next summary.
- Use only judgment ids that appear here. Never invent one.
- Never invent figures on a variant. Use the person's data and list each in the variant's claims, or mark the copy as placeholder.${
    hasReferenceChanges
      ? `\n- references_changed lists the references the person added, changed or retired while this round was open. ${REFERENCE_CHANGES}`
      : ""
  }`;
  if (!direction) {
    return rules;
  }
  const { label, instruction } = roundDirectionFor(direction);
  const nothingToCorrect =
    direction === "polish" && hasNothingToCorrect
      ? `\nThe person chose ${label} but sent no round note and no judgments, so there is nothing to correct. Ask them what to correct before you render anything.`
      : "";
  return `The person chose a direction for the next round: ${label} (next_direction "${direction}"). ${instruction} This replaces the general advice on how widely to explore.${nothingToCorrect}
In your next ready_round summary, state how you applied the direction and what you could not follow.

${rules}`;
}

/** With get_feedback, when the person has not sent the round yet. */
export function pendingGuidance(round: number, reviewUrl: string): string {
  return `The person has not sent round ${round} yet. This is not an error. Either call get_feedback again, or tell them you are waiting and stop until they say they have pressed "Send to agent" at ${reviewUrl}. Do not start the next round or guess at their judgments.`;
}

/** With ready_round: what to say to the person. */
export function handoverGuidance(round: number, reviewUrl: string): string {
  return `Round ${round} is ready. Tell the person to open ${reviewUrl}, mark and rate what they like and dislike, and press "Send to agent". Then call get_feedback.`;
}

// === PRIVATE HELPERS ===

/** How many variants and how widely to explore. A direction the person sent replaces the general advice and advises no count. */
function breadthAdvice(round: number, maxVariants: number, direction: RoundDirection | null): string {
  if (round === 1) {
    return `Round 1 has no judgments to go on, so go wide: close to the limit of ${maxVariants}, with genuinely different directions (different layout, type, palette or rendering method), not variations of one idea. State the number and why in the ready_round summary.`;
  }
  if (!direction) {
    return `Choose how many variants to make, up to ${maxVariants}. As judgments converge, go narrower: 3 to 6 variants refining what was rated well, plus one or two explorations of something new. If the last feedback was mostly negative or empty, stay wide. State the number and why in the ready_round summary.`;
  }
  const { label, instruction } = roundDirectionFor(direction);
  return `The person chose a direction for this round: ${label} (previous_direction "${direction}"). ${instruction} This replaces the general advice on how widely to explore. Their note on the whole round, the fixed references and the required copy outrank it; it outranks your reading of the ratings. Choose how many variants to make, up to ${maxVariants}; the direction sets no number. In the ready_round summary, state the number and why, how you applied the direction, and what you could not follow.`;
}
