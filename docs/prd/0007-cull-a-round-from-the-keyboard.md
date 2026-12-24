---
id: PRD-0007
title: Cull a round from the keyboard
status: shipped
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

- Rating a whole design. Stars stay on regions, where they say what was liked.
- Deleting rejected files.
- Choosing the final design (PRD-0011) or comparing two (PRD-0008).
- Turning a rejection into a lasting preference.

## Open questions

None. Decided on 2026-12-24:

- **A flag, a rating, or both.** A flag only: pick, reject or none.
- **Whether flagging moves on.** No. The current variant stays until the person moves.
- **Whether the keys work while inspecting.** Yes, P and X apply to the design open in the inspect screen.
- **Where a flag is stored.** In the round's `judgments.json`, beside its regions and judgments, so it is saved, locked and sent with them. This changes the contract, so an ADR for this PRD records the shape and the contract version before code.
- **Response time.** 100 ms on a round of 100 variants.

Decided while building, on 2026-12-24:

- **Left and right at the end of a row.** They follow reading order onto the next or previous row, so one key walks the whole sheet. Up and down move one row and stop at the first and last.
- **How the three states look.** A picked tile has a thin border and its P control filled. A rejected tile has its artwork dimmed and its X control filled. The current tile has a ring outside its frame, so a tile that is both picked and current shows both.
- **Which controls a round shows.** A judged round shows only the control of the flag that is set, disabled. A rendering round shows none.
- **Where a failed save shows on the inspect screen.** Beside the Pick and Reject buttons, with a retry.
- **Alt on the inspect screen.** A key with Alt held is ignored unless a region is placed, where Alt is the one-pixel nudge.

## Requirements

1. While a round is `ready`, the contact sheet MUST let the person give each variant a flag (pick, reject or none) with the keys below and with labelled controls on each tile.

   | Key | Action |
   | --- | --- |
   | ← → ↑ ↓ | Move to the neighbouring visible variant; ← and → carry on across the end of a row |
   | P / X | Pick or reject the current variant; the same key again clears it |
   | Enter or Space | Inspect the current variant |
   | M | Show marked variants only, as today |

2. The contact sheet MUST show which variant is current, MUST show picked and rejected variants apart from each other and from unflagged ones, and MUST show the list of keys.
3. Setting a pick MUST clear a reject on the same variant, and the reverse.
4. Setting or clearing a flag MUST NOT move the current variant.
5. Setting or clearing a flag MUST NOT create or change a region or a judgment on a region.
6. While a round is `ready`, the inspect screen MUST let the person flag the design it shows, with P and X and with labelled controls.
7. While a round is `judged`, the contact sheet and the inspect screen MUST show its flags and MUST refuse changes to them (PRD-0001 requirement 7).
8. The contact sheet MUST offer the filters All, Picked, Rejected, Unflagged and Marked, each with its count.
9. When a change takes the current variant out of the filtered view, the current variant MUST become the next visible one, or the previous one at the end, and focus MUST go to the filter when none is left.
10. Returning from the inspect screen MUST restore the filter, the scroll position and the current variant.
11. The keys MUST be ignored while focus is in a text field or in a control with keys of its own, and when Ctrl, Alt or Meta is held.
12. Flags MUST be saved as judgments are (PRD-0001 requirement 6): with no save action, with a failed save shown beside the variant it belongs to and a way to retry, and with sending refused until every flag is saved.
13. `get_feedback` MUST return the round's flags apart from its region judgments, each with its variant ID. A variant with no flag and no region MUST stay in `unjudged_variants`.
14. The server's guidance MUST tell the agent that a reject means not to continue that design as a whole, that a pick means it is worth continuing, and that a judgment on a region of either still applies to that region.
15. On a round of 100 variants, moving to another variant or setting a flag MUST show on the sheet within 100 ms.
16. The project site, which has no server, MUST keep working: flags stay in the tab.

## Success criteria

- Go through a fifty-variant fixture with the keyboard alone, filter to picks, inspect one, reject it there and return to the sheet. Reload the page: the same flags are there.
- Reject a variant that has a region rated 5 for typography. The agent receives the reject for the design and the 5 for the region, each with its scope.
- Type "PX" into a note. No flag changes.
- Make a save fail while moving quickly through the sheet, retry and send. Each flag is on the variant it was made for, once.
