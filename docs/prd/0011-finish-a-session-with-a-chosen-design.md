---
id: PRD-0011
title: Finish a session with a chosen design
status: approved
date: "2026-12-24"
---

# PRD-0011: Finish a session with a chosen design

<!-- status: draft | approved | shipped | abandoned -->

## Problem

A session ends in conversation. The person says in chat which design they chose, and the agent is told to stop and name it by round and id. Nothing in the session folder records the choice, so the review page cannot show which design won, another agent reopening the session cannot know it is over, and the person has no way to end a session from the page they are looking at. If the design they want is from an earlier round, they also have to describe it precisely enough for the agent to find, because variant IDs repeat from round to round.

## Goals

- The person ends a session on the review page by choosing one design, from any round, without another render.
- The choice is in the session folder, so any agent that opens the session knows it is finished and which design won (ADR-0002).
- The person can change their mind and carry on.

## Non-goals

- Keeping benchmarks in view while rounds continue. That is PRD-0006; a final design does not have to be a survivor.
- Packaging the final design, its source or its references for delivery. The export screen still gives the image as it is.
- Deleting or archiving the session folder.

## Open questions

None. Decided on 2026-12-24:

- **Which design can be chosen.** Any variant of any round.
- **A round still waiting for review.** It is sent with its marks and judgments as they stand.
- **A round still rendering.** The choice is allowed and the round is left as it is.
- **Whether the session can go on.** `start_round` is refused while the session is finished, and the person can reopen it on the review page.
- **Where it is stored.** One file of its own at the top of the session folder, written only by the review page. This changes the contract, so an ADR for this PRD records the file's shape and the contract version before code.

## Requirements

1. The review page MUST let the person choose any variant of the session as the final design.
2. Before recording the choice, the review page MUST ask the person to confirm, naming the variant by round and label, such as R1 V-02, and saying what happens to the latest round.
3. When the person confirms, the server MUST record the final design in one file in the session folder as a round number and a variant ID, validated like every other record. A refused write MUST leave the folder as it was.
4. If the latest round is `ready` when the choice is recorded, then the server MUST send that round with its judgments as they stand (PRD-0001 requirement 7) in the same write, so that either both happen or neither does.
5. If the latest round is `rendering` when the choice is recorded, then the server MUST leave that round as it is.
6. While a final design is recorded, the server MUST refuse `start_round`, `add_variant` and `ready_round` with an error that says the session is finished and that the person can reopen it on the review page.
7. While a final design is recorded, `open_session` and `get_feedback` MUST return its round, variant ID and image path, with guidance that tells the agent to stop rendering and to name the design by round and id.
8. `get_feedback` MUST still return the judgments of a round sent under requirement 4.
9. While a final design is recorded, the review page MUST show that the session is finished and MUST label the final design wherever that variant is shown.
10. The review page MUST let the person reopen a finished session, which removes the record. After that `start_round`, `add_variant` and `ready_round` MUST work as they did before.
11. Reopening MUST NOT change any round, variant or judgments file. A round sent under requirement 4 stays `judged`.
12. If the final design's variant record or image is missing, then the server MUST report it with the other session problems (PRD-0001 requirement 10), and the review page MUST offer to reopen the session. It MUST NOT show another variant in its place.
13. The project site, which has no server, MUST keep working: the final design stays in the tab.

## Success criteria

- Choose R1 V-02 as the final design while round 3 is `ready`. Round 3 becomes `judged` with the marks it had, the agent reads R1 V-02 from `get_feedback`, and `start_round` is refused with the reason.
- Choose a final design while the agent is rendering round 4. The agent's next `add_variant` is refused with the reason, and round 4's files are unchanged.
- Reopen the session. `start_round` opens the next round, and every earlier round folder is unchanged, byte for byte.
- A second agent calls `open_session` on a finished session and can name the final design by round and id without reading anything else.
- The end-to-end test finishes a session from the review page and the agent reads the final design from `get_feedback`.
