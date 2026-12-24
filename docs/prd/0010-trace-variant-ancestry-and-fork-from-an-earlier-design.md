---
id: PRD-0010
title: Trace variant ancestry and fork from an earlier design
status: draft
date: "2026-12-24"
---

# PRD-0010: Trace variant ancestry and fork from an earlier design

<!-- status: draft | approved | shipped | abandoned -->

## Problem

The history screen lists rounds in order, each described as the agent's answer to the one before, and shows which judgments a round's variants answered. That does not say which design supplied a variant's layout, or where a discarded direction began. The contract records no parent at all: the page takes each round's parent to be the round before it. A designer who wants to go back to an early idea has to describe it in the round note, and the work that came after it has no visible relation to the new attempt.

This document depends on PRD-0009, which records the sources a variant was made from. Without those there are no links to draw.

## Goals

- The person can trace a design to the designs it was actually made from, including combinations.
- The person can restart from an earlier candidate without losing the current direction.
- The route to a chosen result is easy to show someone else.

## Non-goals

- Reconstructing missing ancestry from visual similarity.
- Rewriting or reordering judged rounds.
- General version control, or a video editor.

## Open questions

- **Whether a fork is separate from PRD-0009's base.** Rounds stay numbered in one line, so a fork is a next round whose base is an older variant. Options: PRD-0009 owns choosing the base and this document only adds a shortcut to it from history, as below; or the fork is its own record, which needs its own ADR.
- **Next round or new session.** Options: a fork is the next numbered round; or it opens a separate session that copies the brief and references.
- **A round that is still `ready`.** `start_round` refuses until the latest round is judged. Options: the person sends the round first, as below; or confirming a fork sends it with its judgments as they stand.
- **Whether this is one document.** The view, the fork and the export are three capabilities. Options: keep them together; or split the export, and a timelapse if one is wanted, into its own PRD.

## Requirements

1. The history screen MUST offer a thumbnail view grouped by round beside the existing list, with each thumbnail labelled by round and variant, such as R2 V-03.
2. The thumbnail view MUST mark rejected variants (PRD-0007), the survivor and the final design (PRD-0006) where those are recorded.
3. The thumbnail view MUST draw a link between two variants only where the later one records the earlier as a source (PRD-0009). A `responds_to` reference MUST NOT be drawn as a parent.
4. Selecting a link MUST show which categories were taken from that source.
5. Selecting a variant MUST highlight its ancestors and descendants and MUST offer to open the original in the inspect screen.
6. Everything in the thumbnail view MUST be reachable and operable with the keyboard alone.
7. A session with no recorded sources MUST open in the thumbnail view with no links, and each variant's ancestry MUST read as not recorded.
8. While the latest round is `judged` and no later round has started, the history screen MUST let the person choose an earlier variant as the starting point of the next round [ASSUMPTION: confirm]. While the latest round is `rendering` or `ready`, the page MUST say what has to happen first and MUST NOT record a fork.
9. Before a fork is recorded, the review page MUST ask the person to confirm, showing the starting variant's label, the brief's direction, and the note and direction sent with the latest round, which still apply. Cancelling MUST leave the session folder unchanged.
10. After a fork, `start_round` MUST return the starting variant's round, ID and image path with guidance to start from its saved source. The round it opens MUST take the next number, and opening it MUST NOT change any file of an existing round.
11. If the starting variant's record or image is missing, then the review page MUST refuse the fork with a message that names the missing file and says what to restore.
12. The review page MUST let the person export the selected variant's ancestry as one PNG of thumbnails, labels and links. The export MUST NOT contain notes, profile data (PRD-0004) or file paths.
13. The project site, which has no server, MUST keep working: the view and the export work there, and a fork stays in the tab.

## Success criteria

- Make a variant from two sources, then fork from one of its grandparents. After reopening, both lines are in the thumbnail view, the combined variant has two links and the fork's first variant links to the variant it started from.
- Open the two-round fixture, which records no sources. Its judgment references are still in the list view and no link is drawn.
- Try to fork while a round is `ready`. The page says the round has to be sent first, and no round is created.
- Export one variant's ancestry. Both of its sources are in the image, unrelated variants are not, and a note written on one of them is not.
