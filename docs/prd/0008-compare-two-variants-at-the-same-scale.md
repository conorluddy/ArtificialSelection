---
id: PRD-0008
title: Compare two variants at the same scale
status: draft
date: "2026-12-24"
---

# PRD-0008: Compare two variants at the same scale

<!-- status: draft | approved | shipped | abandoned -->

## Problem

Two finalists differ only in headline spacing. Moving between inspection screens resets the designer's point of reference, while labels and earlier ratings can bias a close call.

## Goals

- Compare the same detail at the same scale across variants and rounds.
- Let the person judge the artwork before seeing which version they previously preferred.

## Non-goals

- Automatic image scoring, alignment of moved elements, or running a knockout tournament.

## Open questions

- Is a sequence of blind pairwise choices useful enough to warrant a tournament later, or does manual pairing suffice?
- Should a preference be stored separately or simply lead to Pick or Keep as survivor? [ASSUMPTION: confirm] Reuse existing actions after revealing the pair.

## Requirements

1. The person MUST be able to choose two distinct variants in the same session, including an earlier survivor, without first rating either. Same-numbered variants in different rounds MUST remain distinguishable.
2. Side by side, instant switching and a draggable divider MUST use the same canvas scale and centre for both images. Zooming, panning, swapping sides and changing modes MUST keep the same artwork point in view.
3. A keyboard user MUST be able to switch images, move the divider, reset the view and return to the originating selection. The controls MUST have accessible names.
4. In blind mode the page MUST randomise the initial assignment to A and B, hide identifying labels, ratings, marks and provenance from visible and accessible UI, and keep the assignment stable until reveal. The artwork itself MUST remain unchanged.
5. Reveal MUST identify the original round and variant for each side. Viewing or swapping MUST leave judgments untouched. Any explicit selection after reveal MUST target the displayed source and respect judged-round locks.
6. If either image fails to load, the page MUST identify the affected side, offer retry or replacement and disable comparison until both images are available.

## Success criteria

- Compare two test images with registration marks and a shifted headline. Zoom into a corner, switch modes and move the divider. The marks stay aligned and the shift remains visible.
- Compare R1/V01 with R3/V01 blind, swap sides and reveal. Verify the identities against the displayed artwork and confirm neither round changed.
- Complete the comparison by keyboard and return to the same contact-sheet filter and focused variant.
