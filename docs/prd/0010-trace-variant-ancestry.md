---
id: PRD-0010
title: Trace variant ancestry
status: approved
date: "2026-12-24"
---

# PRD-0010: Trace variant ancestry

<!-- status: draft | approved | shipped | abandoned -->

## Problem

The history screen lists rounds in order, each described as the agent's answer to the one before, and shows which judgments a round's variants answered. That does not say which design supplied a variant's layout, or where a direction the person went back to began. Once PRD-0009 lets a round start from any earlier variant and take traits from several, the order of the rounds stops describing how a design came about, and the list has no way to show it.

This document depends on PRD-0009, which records the sources a variant was made from. Without those there are no links to draw. It reads those records and writes nothing, so the session contract does not change.

## Goals

- The person can trace a design to the designs it was actually made from, including combinations.
- The person can see where a direction started and what came of it, across rounds.

## Non-goals

- Starting a round from an earlier design. That is the base in PRD-0009.
- Exporting the ancestry as an image or a timelapse.
- Reconstructing missing ancestry from visual similarity.
- Rewriting or reordering judged rounds.

## Open questions

None. Decided on 2026-12-24:

- **The fork.** It belongs to PRD-0009, as the base of the next round.
- **The export.** Dropped until someone asks for it.

## Requirements

1. The history screen MUST offer a thumbnail view grouped by round beside the existing list, with each thumbnail labelled by round and variant, such as R2 V-03.
2. The thumbnail view MUST mark rejected and picked variants (PRD-0007), survivors (PRD-0006) and the final design (PRD-0011) where those are recorded.
3. The thumbnail view MUST draw a link between two variants only where the later one records the earlier as a source (PRD-0009). A `responds_to` reference MUST NOT be drawn as a parent.
4. Selecting a link MUST show which categories were taken from that source.
5. Selecting a variant MUST highlight its ancestors and its descendants.
6. Selecting a variant MUST offer to open the original in the inspect screen.
7. Everything in the thumbnail view MUST be reachable and operable with the keyboard alone.
8. A session with no recorded sources MUST open in the thumbnail view with no links, and each variant's ancestry MUST read as not recorded.
9. The thumbnail view MUST NOT write to the session folder.
10. The thumbnail view MUST work on the project site, which has no server.

## Success criteria

- Make a variant from two sources, then start a round from one of its grandparents. After reopening, both lines are in the thumbnail view, the combined variant has two links and the new round's variants link to the variant they started from.
- Open the two-round fixture, which records no sources. Its judgment references are still in the list view, no link is drawn and each variant's ancestry reads as not recorded.
- Select a variant with the keyboard alone, follow a link to its source and open that source in the inspect screen.
