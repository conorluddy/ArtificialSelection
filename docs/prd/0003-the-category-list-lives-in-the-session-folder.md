---
id: PRD-0003
title: The category list lives in the session folder
status: draft
date: "2026-12-21"
---

# PRD-0003: The category list lives in the session folder

<!-- status: draft | approved | shipped | abandoned -->

## Problem

A person's categories (Typography, Colour, Spacing, Imagery, and any they add or reword) say what they look for and how they want it judged. Today the editable list is kept in the browser's local storage, keyed by session. Each judgment carries a snapshot of its category, so the agent sees the ones that were used, but the list itself is not in the session folder. Open the session in another browser, clear site data, or hand the folder to someone else, and the person's categories are back to the four defaults. The agent also never sees a category until it has been used on a judgment, so it cannot design towards guidance the person wrote in advance. It is the one piece of state ADR-0002 allowed to live outside the folder.

## Goals

- A session's categories go wherever its folder goes: another browser, another machine, a git clone.
- The agent can read the person's categories and their guidance before rendering, not only after a judgment uses one.
- Nobody loses a list they have already edited.

## Non-goals

- Categories shared across sessions or kept per person. This PRD moves the existing per-session list; a shared library is a separate question.
- Letting the agent edit categories. They are the person's words, like a reference note.
- Changing what a judgment stores. It keeps its own snapshot, so a later edit never rewrites history.

## Open questions

- **Contract version.** A new file is an addition, but ADR-0003 made records strict and ADR-0002 says a shape change needs a version decision. Options: 1.1.0, with 1.0.0 folders read as having the default list; or treat the file as optional within 1.x and bump nothing.
- **Starting list for a new session.** The four built-in defaults, as now, or the list from the person's most recent session under the same root.

## Requirements

1. The category list and its order MUST be stored in the session folder as one file with a versioned schema, validated like every other record.
2. When the person adds, edits, reorders or removes a category on the review page, the change MUST reach that file without a separate save action, and a refused write MUST leave the file as it was.
3. When a session folder has no category file, the page MUST show the default list and MUST NOT write the file until the person changes something.
4. When the page opens a session that has no category file but has a list in this browser's local storage, it MUST offer that list once and write it to the folder if the person accepts [ASSUMPTION: offer, not silent migration; confirm].
5. `open_session` MUST return the session's categories with their guidance, and the server's guidance to the agent MUST say that they are the person's and are not to be edited.
6. While a round is `judged`, editing a category MUST NOT change the snapshots on that round's judgments.
7. If the category file is damaged, then the page MUST report it with the other session problems, with the file and a suggested fix.
8. The project site, which has no server, MUST keep working: its categories stay in the tab.

## Success criteria

- A session edited in one browser shows the same categories, in the same order, in another.
- The end-to-end test edits a category's guidance, and the agent reads the new guidance from `open_session` before the next round.
- A session folder written by version 0.1.0 opens without an error.
