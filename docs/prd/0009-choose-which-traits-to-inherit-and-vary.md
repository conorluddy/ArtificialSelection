---
id: PRD-0009
title: Choose which traits to inherit and vary
status: draft
date: "2026-12-24"
---

# PRD-0009: Choose which traits to inherit and vary

<!-- status: draft | approved | shipped | abandoned -->

## Problem

"Keep the layout of V-02, use the lettering from V-05 and go wild with colour" is three different decisions. Today the person can only write that in the round note, or tap the one preset that says "Keep the layout". The agent's own rule for carrying something forward is a rating: keep what was rated 4 or 5 and vary one thing around it. A high rating does not say which details must survive and which may change. And when the next round arrives, a variant records the judgments it answers (`responds_to`) but not which designs it was made from.

## Goals

- The person chooses a starting design, borrows named traits from other variants and sets how far each trait may change.
- The person can see which requests shaped a result, and where the agent says it had to compromise.

## Non-goals

- Editing layers or prescribing renderer settings.
- Pixel-level fidelity from a generative tool.
- Checking the result. The tool never looks at pixels or calls a model, so a lock is a request the agent reports on, not something the server verifies.

## Open questions

- **Where the requests and the sources are stored.** The requests are new fields the person writes with a judged round, and a variant's sources are a new field on the variant record and on `add_variant`. Both change the contract (ADR-0002, ADR-0003) and need an ADR and a contract version.
- **Whether an older variant can be the base.** Options: any variant in the session, as below; or only variants of the round being sent. If any variant, this is also PRD-0010's fork, and one of the two documents should own it.
- **Whether a base is required.** Options: a trait instruction can be sent without one; or setting any instruction requires a base.
- **What happens to the "Keep the layout" preset.** Options: a locked Layout instruction replaces it, as PRD-0005's direction replaces the breadth presets; or it stays as a sentence in the note.
- **A source that is a marked region.** Options: the page suggests the category already on that region's judgment; or the person always chooses.

## Requirements

1. While a round is `ready`, the review page MUST let the person choose one variant as the base for the next round, from any `ready` or `judged` round of the session [ASSUMPTION: confirm].
2. For each unarchived category of the session (PRD-0003), the review page MUST let the person set at most one trait instruction: a level, and optionally a source, which is a variant or a marked region.
3. The review page MUST offer the four levels below and MUST explain each in design terms.

   | Level | Example for typography |
   | --- | --- |
   | Locked | Preserve the chosen type treatment |
   | Low | Adjust spacing within that treatment |
   | Moderate | Explore weights and scale within the family |
   | High | Try different type families and hierarchies |

4. Before sending, the send screen MUST list the base and every trait instruction with its source's round and variant label, its level and, for a region, the region's note.
5. Setting or clearing a base or a trait instruction MUST NOT change any judgment.
6. When the person sends the round, the server MUST record with the judged round the base and, for each instruction, a snapshot of the category's id, name and guidance, the source's round, variant and region, and the level. Later changes MUST be refused (PRD-0001 requirement 7).
7. `get_feedback` and `start_round` MUST return the base and the trait instructions, with the image path of each source. A later edit to a category MUST NOT change what they return (PRD-0003 requirement 6).
8. `add_variant` MUST accept, apart from `responds_to`, the sources a variant was made from: for each, the round, the variant ID and the categories taken from it. The server MUST refuse a source that is not a variant of an earlier round in the session.
9. The server's guidance MUST say that the round note outranks a trait instruction, and that a trait instruction outranks the direction in PRD-0005 and the agent's reading of the ratings.
10. The guidance MUST tell the agent to start from the saved source of the base, and to tell the person before substituting anything when a fixed reference or the required copy conflicts with an instruction or a source cannot be read.
11. The guidance MUST tell the agent to list in its `ready_round` summary every instruction it could not follow.
12. The review page MUST show each variant's recorded sources, and MUST present a lock as what was asked for. It MUST NOT label a result as matching a lock.
13. A round sent with no base and no trait instruction MUST be sent and read exactly as it is today.
14. The project site, which has no server, MUST keep working: the base and the instructions stay in the tab.

## Success criteria

- Lock the layout of R1 V-02, take the lettering of R2 V-05 at Low and set colour to High. Send, close the session and reopen it: the agent receives the base and all three instructions from `start_round`.
- Rename the lettering category after sending. The sent round still shows the original wording, and the next round's variants show the sources they recorded.
- Send a round with no base and no instruction. The agent's results are the same as before this feature.
- The end-to-end test sends a locked Layout instruction, and a round-two variant records the base as its source.
