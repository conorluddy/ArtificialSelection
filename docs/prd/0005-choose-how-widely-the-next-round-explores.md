---
id: PRD-0005
title: Choose how widely the next round explores
status: shipped
date: "2026-12-24"
---

# PRD-0005: Choose how widely the next round explores

<!-- status: draft | approved | shipped | abandoned -->

## Problem

A person gives the headline five stars and asks for a completely different composition. The agent has to work out how far to go from the ratings and a sentence in the round note. The send screen has three presets for this (Go wider, Narrow down, Nearly there), but each is only a sentence added to the note: nothing else is stored or sent, and the page finds the sentence again by its exact text, so rewording it loses the choice. On the agent's side the breadth of a round is decided by general guidance: from round two on, as the judgments converge, 3 to 6 refinements of what was rated well plus one or two explorations. The person has no way to overrule that except in prose. The same guidance treats a region that has a note and no stars as neutral, so a note the person took the trouble to write can be passed over.

## Goals

- The person sets the breadth of the next round as one choice, and their own note stays as they typed it.
- The agent reads that choice as a value, not by interpreting a sentence, and it outranks the general advice.
- Every note the person writes on a region is acted on, rated or not.

## Non-goals

- Choosing a rendering tool or a model setting.
- Limits on a single trait, such as "keep the layout". That is PRD-0009.
- Setting how many variants to make. The count presets and the brief's `max_variants` stay as they are, and a direction advises no count.

## Open questions

None. Decided on 2026-12-24:

- **How many directions.** Four. Combining traits across variants is left to PRD-0009.
- **What Refine points at.** Designs with a region rated 4 or 5, or a region that carries a note, whatever its rating.
- **How long the choice lasts.** The next round only.
- **Where it is stored.** On the judged `round.json`, beside `person_note`. This changes the contract, so an ADR for this PRD records the field and the contract version before code.
- **A note without a rating.** Corrected here, in requirement 9.

## Requirements

1. While a round is `ready`, the send screen MUST offer the directions below as one choice that can be cleared, with the chosen direction's explanation visible and the others' available on hover.

   | Direction | What the agent is told |
   | --- | --- |
   | Wild | Try approaches unrelated to this round, inside the brief and the fixed references. |
   | Explore | Take what was rated 4 or 5 as a starting point for new directions. |
   | Refine | Stay close to the designs that have a region rated 4 or 5 or a region with a note, and vary one aspect at a time. |
   | Polish | Change only what the notes ask to be corrected. |

2. The send screen MUST start every round with no direction chosen.
3. The direction MUST replace the three breadth presets. The count and scope presets MUST stay.
4. Choosing, changing or clearing a direction MUST NOT change the text of the round note.
5. When the person sends the round, the server MUST record the direction, or that there is none, on the judged round record, and MUST refuse later changes to it as it does for the round's judgments (PRD-0001 requirement 7).
6. `get_feedback` MUST return the direction with the judged round, and `start_round` MUST return the direction sent with the round before the one it opens.
7. The history screen MUST show the direction sent with each round.
8. When a direction was sent, the guidance returned with `get_feedback` and `start_round` MUST give that direction's instruction in place of the general advice on how widely to explore. When none was sent, that advice MUST be what it is today.
9. The guidance returned with `get_feedback` MUST tell the agent to act on every note, whether or not its judgment carries a rating, and MUST NOT describe a judgment with a note and no rating as neutral.
10. The guidance MUST say that the round note, the fixed references and the required copy outrank the direction, and that the direction outranks the agent's reading of the ratings.
11. If Polish is chosen on a round with no round note and no judgment, then the send screen MUST say so before sending, and when the round is sent like that the guidance MUST tell the agent to ask the person what to correct before rendering.
12. The guidance MUST tell the agent to state in its next `ready_round` summary how it applied the direction and what it could not follow.
13. A round whose note holds a sentence from an old breadth preset MUST show that note verbatim, and the page MUST NOT read a direction from it.
14. The project site, which has no server, MUST keep working: the direction stays in the tab.

## Success criteria

- Send identical ratings as Wild and as Polish. The agent receives a different direction and different guidance, and only the Polish guidance limits it to the corrections in the notes.
- Switch from Explore to Refine, clear the choice, then send. The typed note and the count preset survive, and `get_feedback` reports no direction.
- Send a round as Refine, then open the send screen of the next round. No direction is chosen.
- Open a session whose round 1 note says "explore new directions rather than refining these". The note reads as it was sent and no direction is shown.
- The end-to-end test sends round 1 as Refine with one unrated note, and the agent reads that value from `get_feedback` and from `start_round`, with guidance to act on the note.
