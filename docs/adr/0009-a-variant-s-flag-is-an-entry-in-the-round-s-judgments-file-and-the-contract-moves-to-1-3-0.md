---
id: ADR-0009
title: "A variant's flag is an entry in the round's judgments file, and the contract moves to 1.3.0"
status: accepted
date: "2026-12-24"
prd: PRD-0007
---

# ADR-0009: A variant's flag is an entry in the round's judgments file, and the contract moves to 1.3.0

## Context

PRD-0007 lets the person give a whole variant a flag, pick or reject, from the keyboard, so a wide round can be shortlisted without drawing a region on each design. Every opinion recorded so far is a judgment on a region, and the agent cannot tell a design the person dismissed from one they never looked at. PRD-0007 decided the flags live in the round's `judgments.json`, beside its regions and judgments, so they are saved, locked and sent with them. ADR-0002 says a change to the contract's shape needs a version decision, and ADR-0003 made records strict, so the new field must be named in the schema. Folders written at 1.2.0 and earlier exist, including the committed `fixtures/demo-session`, and their `judgments.json` has no such field.

## Decision

`judgments.json` gains `flags`: an array of `{ variant_id, flag }`, where `flag` is `"pick"` or `"reject"`. A variant with no entry has no flag; there is no stored "none". It is an array of strict objects, like `regions` and `judgments`, not a map keyed by variant, so a later field on a flag is an addition to the object and the cross-file rules can name an entry by its index.

The field is optional when read: a file without it, which is every file written at 1.2.0 or earlier, is valid and means no flags. Every write from the review page from now on includes it, as an array that may be empty.

Two rules join the session check: a `variant_id` must be a variant of the same round, and a variant may appear in `flags` at most once. A flag needs no region and creates none.

The existing judgments endpoint writes the flags, as part of the whole file, so they are refused once the round is judged and locked when the round is sent, exactly as regions and judgments are. The agent's tools never write them. `get_feedback` returns them apart from the region judgments, and a variant with no flag and no region stays in `unjudged_variants`.

The contract moves to 1.3.0.

## Consequences

- The agent can tell rejected from not looked at, and the guidance can say what each flag means for the design as a whole.
- Flags ride the save path that judgments already have: one whole-file write per round, the same failure and retry, the same lock. No new endpoint and no new file.
- A 1.2.0 folder opens unchanged. A program that only knows 1.2.0 and is strict about fields will refuse a `judgments.json` written at 1.3.0.
- A flag carries no time and no note. Saying why a design was rejected still means marking a region or writing the round note.
- A flag belongs to one round. Rejecting a design does not carry to later rounds; PRD-0007 leaves lasting preferences out.
