---
id: PRD-0010
title: Trace variant ancestry and fork from an earlier design
status: draft
date: "2026-12-24"
---

# PRD-0010: Trace variant ancestry and fork from an earlier design

<!-- status: draft | approved | shipped | abandoned -->

## Problem

Round history can explain which judgments a variant answered. That does not establish which design supplied its layout or where a discarded direction diverged. A designer who wants to revisit an early idea risks losing the work that came after it.

## Goals

- Trace a design to its actual sources, including combinations, and explore an earlier candidate without losing the current direction.
- Make the route to a chosen result easy to show someone else.

## Non-goals

- Reconstructing missing ancestry by visual similarity, rewriting judged rounds, or building a general version control or video editing tool.

## Open questions

- Should a fork continue as the next numbered round with an older parent, or open a separate session? [ASSUMPTION: confirm] Start with the next numbered round so the existing review sequence stays linear.
- Would an optional timelapse add enough value beyond a still export to justify a separate feature?

## Requirements

1. History MUST offer a thumbnail view grouped by round alongside the existing list. Each variant MUST have a distinct round and variant label. Explicit rejections, survivors and the chosen result MUST be distinguishable when recorded.
2. The view MUST draw links only for recorded source relationships, including multiple parents from PRD-0009. Selecting a link MUST show which traits came from that source. Judgment references alone MUST NOT imply parentage.
3. Selecting a variant MUST reveal its ancestors and descendants, offer inspection of the original and provide the same navigation by keyboard. Older sessions without recorded sources MUST remain browsable with ancestry labelled unknown where appropriate.
4. When another round may start, the person MUST be able to choose an earlier variant and confirm a fork. The confirmation MUST identify the source, current brief and any newer feedback that will apply. Cancelling MUST leave the session unchanged.
5. The agent MUST receive the chosen starting point before rendering. A fork MUST obey the existing round lifecycle, preserve the original branch and keep later judged records unchanged. Missing sources MUST block the fork with a recovery message.
6. The person MUST be able to export a still of the selected ancestry with thumbnails and labels. By default it MUST omit private notes, profile data and local file paths.

## Success criteria

- Combine two parents, then fork from one grandparent. Both paths remain reachable after reopening, the combined child has two source links and the fork points to its actual source.
- Open the existing two-round fixture. Judgment links remain accessible without inventing parent links. Attempting to fork while a round awaits review creates no round.
- Export a chosen path and verify that both contributing parents appear, unrelated branches are excluded and a private note is absent.
