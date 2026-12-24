---
id: PRD-0009
title: Choose which traits to inherit and vary
status: approved
date: "2026-12-24"
---

# PRD-0009: Choose which traits to inherit and vary

<!-- status: draft | approved | shipped | abandoned -->

## Problem

"Keep the layout of V-02, use the lettering from V-05 and go wild with colour" is three different decisions. Today the person can only write that in the round note, or tap the one preset that says "Keep the layout". The agent's own rule for carrying something forward is a rating: keep what was rated 4 or 5 and vary one thing around it. A high rating does not say which details must survive and which may change. A designer who wants to go back to a design from an earlier round has to describe it in prose. And when the next round arrives, a variant records the judgments it answers (`responds_to`) but not which designs it was made from.

## Goals

- The person chooses a starting design from any round, borrows named traits from other variants and sets how far each trait may change.
- Going back to an earlier design does not lose the rounds that came after it.
- The person can see which requests shaped a result, and where the agent says it had to compromise.

## Non-goals

- Editing layers or prescribing renderer settings.
- Pixel-level fidelity from a generative tool.
- Checking the result. The tool never looks at pixels or calls a model, so a lock is a request the agent reports on, not something the server verifies.
- Drawing the relations between variants. That is PRD-0010.

## Open questions

None. Decided on 2026-12-24:

- **Whether an older variant can be the base.** Yes, any variant of the session. That is how the person forks from an earlier design; the agent still opens the next numbered round, so rounds stay in one line.
- **Whether a base is required.** No. A trait instruction can be sent alone.
- **The "Keep the layout" preset.** Removed. A locked Layout instruction replaces it.
- **A source that is a marked region.** The page suggests the category on that region's judgment.
- **Where it is stored.** The base and the instructions go on the judged `round.json`, beside `person_note`. A variant's sources are a new field on the variant record and on `add_variant`. Both change the contract, so an ADR for this PRD records the shapes and the contract version before code.

## Requirements

1. While a round is `ready`, the review page MUST let the person choose one variant as the base for the next round, from any `ready` or `judged` round of the session, and clear it.
2. For each unarchived category of the session (PRD-0003), the review page MUST let the person set at most one trait instruction: a level, and optionally a source, which is a variant or a marked region.
3. The review page MUST offer the four levels below and MUST explain each in design terms.

   | Level | Example for typography |
   | --- | --- |
   | Locked | Preserve the chosen type treatment |
   | Low | Adjust spacing within that treatment |
   | Moderate | Explore weights and scale within the family |
   | High | Try different type families and hierarchies |

4. When the person chooses a marked region as a source, the review page MUST start the instruction on the category of that region's judgment, when it has one, and MUST let the person change it.
5. A trait instruction MUST be sendable with no base chosen.
6. The send screen MUST NOT offer the "Keep the layout" preset. A note that already holds its sentence MUST stay verbatim.
7. Before sending, the send screen MUST list the base and every trait instruction with its source's round and variant label, its level and, for a region, the region's note.
8. When the base belongs to a round earlier than the one being sent, the send screen MUST say so, and MUST say that this round's note and judgments still go to the agent.
9. Setting or clearing a base or a trait instruction MUST NOT change any judgment.
10. When the person sends the round, the server MUST record on the judged round record the base and, for each instruction, a snapshot of the category's id, name and guidance, the source's round, variant and region, and the level. Later changes MUST be refused (PRD-0001 requirement 7).
11. If the base's or a source's variant record or image is missing, then the server MUST refuse to send the round with it, with a message that names the missing file.
12. `get_feedback` and `start_round` MUST return the base and the trait instructions, with the image path of the base and of each source. A later edit to a category MUST NOT change what they return (PRD-0003 requirement 6).
13. The round `start_round` opens MUST take the next number whatever round the base belongs to, and opening it MUST NOT change any file of an existing round.
14. `add_variant` MUST accept, apart from `responds_to`, the sources a variant was made from: for each, the round, the variant ID and the categories taken from it. The server MUST refuse a source that is not a variant of an earlier round in the session.
15. The server's guidance MUST say that the round note outranks a trait instruction, and that a trait instruction outranks the direction in PRD-0005 and the agent's reading of the ratings.
16. The guidance MUST tell the agent to start from the saved source of the base, and to tell the person before substituting anything when a fixed reference or the required copy conflicts with an instruction.
17. The guidance MUST tell the agent to list in its `ready_round` summary every instruction it could not follow.
18. The review page MUST show each variant's recorded sources, and MUST present a lock as what was asked for. It MUST NOT label a result as matching a lock.
19. A round sent with no base and no trait instruction MUST be sent and read exactly as it is today.
20. The project site, which has no server, MUST keep working: the base and the instructions stay in the tab.

## Success criteria

- Lock the layout of R1 V-02, take the lettering of R2 V-05 at Low and set colour to High. Send, close the session and reopen it: the agent receives the base and all three instructions from `start_round`.
- With round 5 `ready`, choose R2 V-03 as the base and send. The agent opens round 6, its variants record R2 V-03 as a source, and rounds 3 to 5 are unchanged, byte for byte.
- Rename the lettering category after sending. The sent round still shows the original wording, and the next round's variants show the sources they recorded.
- Send a round with no base and no instruction. The agent's results are the same as before this feature.
- The end-to-end test sends a locked Layout instruction, and a round-two variant records the base as its source.
