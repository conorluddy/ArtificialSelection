---
id: PRD-0003
title: The category list lives in the session folder
status: approved
date: "2026-12-21"
---

# PRD-0003: The category list lives in the session folder

<!-- status: draft | approved | shipped | abandoned -->

## Problem

A person's categories (Typography, Colour, Spacing, Imagery at the time of writing, and any they add or reword) say what they look for and how they want it judged. Today the editable list is kept in the browser's local storage, keyed by session. Each judgment carries a snapshot of its category, so the agent sees the ones that were used, but the list itself is not in the session folder. Open the session in another browser, clear site data, or hand the folder to someone else, and the person's categories are back to the defaults. The agent also never sees a category until it has been used on a judgment, so it cannot design towards guidance the person wrote in advance. It is the one piece of state ADR-0002 allowed to live outside the folder.

## Goals

- A session's categories go wherever its folder goes: another browser, another machine, a git clone.
- The agent can read the person's categories and their guidance before rendering, not only after a judgment uses one.
- Nobody loses a list they have already edited.

## Non-goals

- Categories shared across sessions or kept per person. This PRD moves the existing per-session list; a shared library is a separate question.
- Letting the agent edit categories. They are the person's words, like a reference note.
- Changing what a judgment stores. It keeps its own snapshot, so a later edit never rewrites history.

## Open questions

None. Decided on 2026-12-22 and recorded in ADR-0006:

- **Contract version.** 1.1.0. The reader accepts any 1.x, so a 1.0.0 folder opens unchanged and reads as having the default list.
- **Starting list for a new session.** The built-in defaults, revised below. Nothing is copied from another session.

## Default list

The first four show in the region popover, so the order matters. Layout replaces Spacing, which was too narrow to hold "the composition is off". A judgment that already carries a `spacing` snapshot keeps showing its name.

| # | id | Name | Guidance |
| --- | --- | --- | --- |
| 1 | `typography` | Typography | Look at typeface, scale, weight, line breaks and hierarchy. |
| 2 | `colour` | Colour | Look at palette, contrast, balance and how colour directs attention. |
| 3 | `layout` | Layout | Look at composition, alignment, margins, rhythm, density and breathing room. |
| 4 | `imagery` | Imagery | Look at subject, crop, treatment, texture and how it supports the message. |
| 5 | `hierarchy` | Hierarchy | Look at what reads first, second and third, and whether that order matches what matters. |
| 6 | `tone` | Tone | Look at the overall mood and whether it matches the direction in the brief. |

## Requirements

1. The category list and its order MUST be stored in the session folder as one file with a versioned schema, validated like every other record.
2. When the person adds, edits, reorders or removes a category on the review page, the change MUST reach that file without a separate save action, and a refused write MUST leave the file as it was.
3. When a session folder has no category file, the page MUST show the default list and MUST NOT write the file until the person changes something.
4. When the page opens a session that has no category file but has a list in this browser's local storage, it MUST show that list and MUST write it to the folder on the person's next category change, without a prompt. Nothing writes local storage any more.
5. `open_session` and `start_round` MUST return the session's categories with their guidance (the agent loops `get_feedback` → `start_round` and never reopens, so an edit between rounds has to reach it there), and the server's guidance to the agent MUST say that they are the person's and are not to be edited.
6. While a round is `judged`, editing a category MUST NOT change the snapshots on that round's judgments.
7. If the category file is damaged, then the page MUST report it with the other session problems, with the file and a suggested fix.
8. The project site, which has no server, MUST keep working: its categories stay in the tab.

## Success criteria

- A session edited in one browser shows the same categories, in the same order, in another.
- The end-to-end test edits a category's guidance, and the agent reads the new guidance from `start_round` before the next round.
- A session folder written by version 0.1.0 opens without an error.
