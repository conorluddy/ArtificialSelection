---
id: PRD-0006
title: Keep a survivor across rounds
status: draft
date: "2026-12-24"
---

# PRD-0006: Keep a survivor across rounds

<!-- status: draft | approved | shipped | abandoned -->

## Problem

By round five the designer suspects that round two was better. The contact sheet shows one round at a time, so finding the earlier image means leaving the current sheet for the history screen, and asking the agent to remake it risks losing the detail that made it work. Ending has the same gap: the person says in chat which design they chose, and the agent is told to name it by round and id, but nothing in the session folder records the choice, so another agent reopening the session cannot know it.

## Goals

- The best design so far stays in view as an unchanged benchmark while new rounds arrive.
- The person can finish with it, after any number of later rounds, without another render.
- The benchmark and the final choice are in the session folder, so they survive the server and the agent (ADR-0002).

## Non-goals

- Promoting the highest-rated variant automatically.
- Making variations of the survivor, or treating it as the parent of the next round. Choosing what a round starts from is PRD-0009.
- Comparing the survivor with another variant. That is PRD-0008.

## Open questions

- **Where it is stored.** This is the first record the person writes that belongs to the session, not to a round, and that stays editable after rounds lock. It is a new file and a contract change (ADR-0002, ADR-0003), and needs an ADR and a contract version.
- **One survivor or several.** Options: one per session; or a short list, with one marked as leading.
- **Who owns "the final design".** Nothing marks a session as finished today. Options: requirement 9 stays here; or finishing a session gets its own PRD. Either way three things are undecided:
  - what happens to a `ready` round when the person finishes: sent with its judgments as they stand, or left unsent;
  - whether only the survivor can be chosen, or any variant;
  - whether `start_round` is refused afterwards, or the session can go on.

## Requirements

1. While a round is `ready` or `judged`, the review page MUST let the person designate one of its variants as the session's survivor, replace the survivor with it, or clear the designation. A session has at most one survivor [ASSUMPTION: confirm].
2. The server MUST store the survivor in the session folder as a round number and a variant ID, validated like every other record. A refused write MUST leave the folder as it was.
3. Wherever the review page shows the survivor, it MUST label it with its round and its variant, such as R1 V-02, because variant IDs repeat from round to round.
4. The contact sheet of every round MUST show the survivor beside that round's variants. When the survivor belongs to the round on screen, the page MUST label its tile and MUST NOT show a second copy.
5. The survivor MUST NOT count towards any other round's variant count or its limit, and designating one MUST NOT create a file in any round folder.
6. Opening the survivor MUST open the original variant in its own round, with its regions and judgments, and exporting it MUST give the bytes of the original image file.
7. Designating, replacing or clearing the survivor MUST NOT change any round, variant or judgments file.
8. `open_session` and `start_round` MUST return the survivor's round, variant ID and image path. The server's guidance MUST say that it is the design to beat, and is not what the next round starts from unless the person says so.
9. The review page MUST let the person choose the survivor as the final design. The server MUST record that choice in the session folder, and `get_feedback` and `open_session` MUST return it with guidance telling the agent to stop rendering and name the design by round and id. A `ready` round is sent with its judgments as they stand [ASSUMPTION: confirm].
10. Designating a survivor MUST NOT end the session or send a round.
11. If the survivor's variant record or image is missing, then the server MUST report it with the other session problems (PRD-0001 requirement 10), and the review page MUST offer to clear the designation. It MUST NOT show another variant in its place.
12. The project site, which has no server, MUST keep working: the survivor stays in the tab.

## Success criteria

- Designate R1 V-02, then have the agent render a full round 2 with its own V-02. Both images are on the round 2 sheet, round 2 still counts only its own variants, and after reopening the session the survivor's export is the original R1 V-02 file, byte for byte.
- Replace the survivor, clear it and reopen. Every round folder is unchanged, byte for byte.
- Choose R1 V-02 as the final design while round 3 is `ready`. The agent reads that exact round and variant from `get_feedback` and stops without starting round 4.
