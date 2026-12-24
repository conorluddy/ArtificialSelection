---
id: PRD-0006
title: Keep a survivor across rounds
status: approved
date: "2026-12-24"
---

# PRD-0006: Keep a survivor across rounds

<!-- status: draft | approved | shipped | abandoned -->

## Problem

By round five the designer suspects that round two was better. The contact sheet shows one round at a time, so finding the earlier image means leaving the current sheet for the history screen, and asking the agent to remake it risks losing the detail that made it work. Nothing in the session folder says which earlier designs are still in the running, so the agent cannot know either.

## Goals

- The best designs so far stay in view, unchanged, as benchmarks while new rounds arrive.
- The benchmarks are in the session folder, so they survive the server and the agent (ADR-0002) and the agent can read them.

## Non-goals

- Promoting the highest-rated variant automatically.
- Making variations of a survivor, or treating one as the parent of the next round. Choosing what a round starts from is PRD-0009.
- Comparing a survivor with another variant. That is PRD-0008.
- Ending the session with a chosen design. That is PRD-0011, which can choose any variant.

## Open questions

None. Decided on 2026-12-24:

- **One survivor or several.** A list of up to five, in an order the person sets. The first is the design to beat.
- **Where it is stored.** One file of its own at the top of the session folder, like `categories.json`, written only by the review page. It is the first record that belongs to the session, not to a round, and that stays editable after rounds lock. This changes the contract, so an ADR for this PRD records the file's shape and the contract version before code.

## Requirements

1. While a round is `ready` or `judged`, the review page MUST let the person add one of its variants to the session's survivors, remove a survivor, and change the survivors' order.
2. A session MUST hold at most five survivors. If the person adds a sixth, then the page MUST refuse it with a message that says to remove one first.
3. The server MUST store the survivors, in order, in one file in the session folder, each as a round number and a variant ID, validated like every other record. A refused write MUST leave the folder as it was.
4. Wherever the review page shows a survivor, it MUST label it with its round and its variant, such as R1 V-02, because variant IDs repeat from round to round.
5. The contact sheet of every round MUST show the survivors, in order, beside that round's variants. When a survivor belongs to the round on screen, the page MUST label its tile and MUST NOT show a second copy.
6. A survivor MUST NOT count towards any other round's variant count or its limit, and adding one MUST NOT create a file in any round folder.
7. Opening a survivor MUST open the original variant in its own round, with its regions and judgments.
8. Exporting a survivor MUST give the bytes of the original image file.
9. Adding, removing or reordering survivors MUST NOT change any round, variant or judgments file, and MUST NOT send a round.
10. `open_session` and `start_round` MUST return the survivors in order, each with its round, variant ID and image path.
11. The server's guidance MUST say that the first survivor is the design to beat, that the others are benchmarks, and that none of them is what the next round starts from unless the person says so.
12. If a survivor's variant record or image is missing, then the server MUST report it with the other session problems (PRD-0001 requirement 10), and the review page MUST offer to remove it from the list. It MUST NOT show another variant in its place.
13. The project site, which has no server, MUST keep working: the survivors stay in the tab.

## Success criteria

- Add R1 V-02 as a survivor, then have the agent render a full round 2 with its own V-02. Both images are on the round 2 sheet, round 2 still counts only its own variants, and after reopening the session the survivor's export is the original R1 V-02 file, byte for byte.
- Add five survivors and try a sixth. It is refused, and the file still lists five in the order set.
- Reorder the survivors, remove one and reopen. Every round folder is unchanged, byte for byte, and `start_round` returns the remaining survivors in the new order.
