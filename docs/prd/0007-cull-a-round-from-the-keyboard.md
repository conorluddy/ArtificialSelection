---
id: PRD-0007
title: Cull a round from the keyboard
status: draft
date: "2026-12-24"
---

# PRD-0007: Cull a round from the keyboard

<!-- status: draft | approved | shipped | abandoned -->

## Problem

A designer looking through fifty alternatives usually knows at a glance which ones deserve a closer look. Opening each image and drawing a region to express an opinion about the whole design slows down that first pass.

## Goals

- Let the person shortlist a large round without leaving the keyboard, then inspect the picks without losing their place.
- Preserve the distinction between liking a detail and wanting to pursue the whole design.

## Non-goals

- Deleting rejected files, picking a final winner or turning a rejection into a lasting taste preference.

## Open questions

- Should flagging advance automatically or keep focus on the same image for a rating? [ASSUMPTION: confirm] Keep focus until the person moves it.

## Requirements

1. The contact sheet MUST offer a keyboard review mode with a visible current variant, a shortcut legend and equivalent labelled controls for pointer users.

   | Key | Action |
   | --- | --- |
   | Left / Right | Move to the previous or next visible variant |
   | P / X | Toggle pick or reject, replacing the opposite flag |
   | 1–5 / 0 | Set or clear the whole-design rating |
   | Space | Inspect the current design |
   | C | Compare the selected pair when PRD-0008 is available |

2. Flags and ratings MUST be independent and reversible while the round is ready. Neither action may create a region or change a region judgment. Judged rounds MUST be read-only.
3. The sheet MUST filter by picked, rejected and unflagged designs and show counts. If a change removes the focused design, focus MUST move to the next visible item, the previous item at the end, or the filter when empty.
4. Returning from inspection MUST restore the filter, scroll position and current variant when still visible. Text entry, focused controls and region editing MUST retain their own keys.
5. The local page MUST save each decision as the person works. A failed save MUST identify the affected design and offer retry. Sending MUST wait for outstanding saves and refuse unresolved failures.
6. On send, `get_feedback` MUST distinguish whole-design decisions from region judgments. An untouched variant MUST remain undecided. The static demo MUST keep decisions in the tab.

## Success criteria

- Review a fifty-image fixture using only the keyboard, filter to picks, inspect a pick and return to it. Reload locally and verify the same flags and ratings.
- Reject a variant with five-star typography. Both signals reach the agent with their correct scope. Typing “PX15” into a note changes neither.
- Fail a save during rapid navigation. Retry and send. Every decision belongs to the intended variant exactly once.
