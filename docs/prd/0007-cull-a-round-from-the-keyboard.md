---
id: PRD-0007
title: Cull a round from the keyboard
status: draft
date: "2026-12-24"
---

# PRD-0007: Cull a round from the keyboard

<!-- status: draft | approved | shipped | abandoned -->

## Problem

A designer looking through fifty alternatives usually knows at a glance which ones deserve a closer look. A brief can allow up to 100 variants a round, and the agent is told to make round 1 wide, close to that limit. But every opinion the page records is a judgment on a region, so saying anything about a whole design means opening it and drawing a rectangle. The sheet has two keys (Enter opens a design, M shows marked ones only). And the agent cannot tell a design the person dismissed from one they never looked at: both come back from `get_feedback` as unjudged, and the feedback rules treat them as neutral.

## Goals

- The person can shortlist a large round without leaving the keyboard, then inspect the picks without losing their place.
- Liking a detail and wanting to pursue the whole design stay two different statements.
- The agent can tell "rejected" from "not looked at".

## Non-goals

- Deleting rejected files.
- Choosing the final design (PRD-0006) or comparing two (PRD-0008).
- Turning a rejection into a lasting preference (PRD-0004).

## Open questions

- **Where a whole-design decision is stored.** A judgment must belong to a region today, so this is a new kind of record and a contract change (ADR-0002, ADR-0003). Options: inside the round's `judgments.json`; or a file of its own in the round folder. This needs an ADR and a contract version.
- **A flag, a rating, or both.** Kept independent, a design can be rejected and hold five stars. Options: both, independent, as below; a flag only; or a rating only, with pick and reject read from it.
- **Whether flagging moves on.** Options: the current variant stays until the person moves; or a flag advances to the next one.
- **Whether the keys work while inspecting.** Options: on the sheet only; or P, X and the digits also apply to the design open in the inspect screen.

## Requirements

1. While a round is `ready`, the contact sheet MUST let the person give each variant a flag (pick, reject or none) and a whole-design rating from 0 to 5, with the keys below and with labelled controls on each tile.

   | Key | Action |
   | --- | --- |
   | ← → ↑ ↓ | Move to the neighbouring visible variant |
   | P / X | Pick or reject the current variant; the same key again clears it |
   | 1 to 5 / 0 | Set or clear the whole-design rating |
   | Enter or Space | Inspect the current variant |
   | M | Show marked variants only, as today |

2. The contact sheet MUST show which variant is current and MUST show the list of keys.
3. Setting a pick MUST clear a reject on the same variant, and the reverse.
4. A flag and a whole-design rating MUST be set and cleared independently of each other [ASSUMPTION: confirm]. Setting either MUST NOT create or change a region or a judgment on a region.
5. While a round is `judged`, the contact sheet MUST show its flags and ratings and MUST refuse changes to them (PRD-0001 requirement 7).
6. The contact sheet MUST offer the filters All, Picked, Rejected, Unflagged and Marked, each with its count.
7. When a change takes the current variant out of the filtered view, the current variant MUST become the next visible one, or the previous one at the end, and focus MUST go to the filter when none is left.
8. Returning from the inspect screen MUST restore the filter, the scroll position and the current variant.
9. The keys MUST be ignored while focus is in a text field or in a control with keys of its own, and when Ctrl, Alt or Meta is held.
10. Flags and ratings MUST be saved as judgments are (PRD-0001 requirement 6): with no save action, with a failed save shown beside the variant it belongs to and a way to retry, and with sending refused until every decision is saved.
11. `get_feedback` MUST return whole-design decisions apart from region judgments, each with its variant ID. A variant with no flag, no rating and no region MUST stay in `unjudged_variants`.
12. The server's guidance MUST tell the agent that a reject means not to continue that design as a whole, that a pick means it is worth continuing, and that a judgment on a region of either still applies to that region.
13. On a round of 100 variants, moving to another variant or setting a flag MUST show on the sheet within 100 ms [ASSUMPTION: confirm].
14. The project site, which has no server, MUST keep working: flags and ratings stay in the tab.

## Success criteria

- Go through a fifty-variant fixture with the keyboard alone, filter to picks, inspect one and return to it. Reload the page: the same flags and ratings are there.
- Reject a variant that has a region rated 5 for typography. The agent receives the reject for the design and the 5 for the region, each with its scope.
- Type "PX15" into a note. No flag or rating changes.
- Make a save fail while moving quickly through the sheet, retry and send. Each decision is on the variant it was made for, once.
