---
id: ADR-0008
title: The direction for the next round is a field on the judged round record, and the contract moves to 1.2.0
status: accepted
date: "2026-12-24"
prd: PRD-0005
---

# ADR-0008: The direction for the next round is a field on the judged round record, and the contract moves to 1.2.0

## Context

PRD-0005 lets the person choose how widely the next round explores: Wild, Explore, Refine, Polish, or nothing. Until now that choice was a sentence added to `person_note`, which the page found again by its exact text and the agent had to interpret. PRD-0005 decided the choice is stored on the judged `round.json` beside `person_note`. ADR-0002 says a change to the contract's shape needs a version decision, and ADR-0003 made records strict, so a new field must be named in the schema. `brief.json` already has a `direction` field (the look and feel being aimed for), and the agent reads both records. Folders written at 1.1.0 exist, including the committed `fixtures/demo-session`, and their judged rounds have no such field.

## Decision

A judged `round.json` gains `next_direction`: `"wild" | "explore" | "refine" | "polish" | null`. It is named `next_direction`, not `direction`, so it cannot be confused with the brief's `direction`, and because it applies to the round after the one that carries it, and to that round only.

The field is optional when read: a judged round without it, which is every round judged at 1.1.0 or earlier, is valid and means no direction. Every send from now on writes it, as one of the four values or `null`. Rendering and ready rounds never carry it.

Only the review page's endpoint, `POST /__selection/sessions/:session/rounds/:NN/judge`, writes it, in the same write that records `person_note` and locks the judgments, so it is locked with them. The agent's tools never write it. `get_feedback` returns it with the judged round and `start_round` returns it as `previous_direction`.

The contract moves to 1.2.0. The four direction ids, their labels and the instruction each gives the agent are constants in `src/session/contract.ts`, shared by the server and the page, as the default categories are.

## Consequences

- The agent reads the person's choice as a value, and the guidance returned with `get_feedback` and `start_round` can be chosen by it.
- A 1.1.0 folder opens unchanged, and nothing reads a direction out of an old note. A program that only knows 1.1.0 and is strict about fields will refuse a round judged at 1.2.0.
- The wording of each instruction lives in code, not in the folder: changing it changes what an old round's direction tells the agent. The stored id is what is recorded, not the sentence.
- A fifth direction, or a direction that lasts longer than one round, is another contract change.
- The direction cannot be changed after the round is sent, like everything else on a judged round.
