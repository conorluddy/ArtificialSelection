---
id: PRD-0008
title: Compare two variants at the same scale
status: approved
date: "2026-12-24"
---

# PRD-0008: Compare two variants at the same scale

<!-- status: draft | approved | shipped | abandoned -->

## Problem

Two finalists differ only in headline spacing. The inspect screen shows one variant at a time, at Fit or 100%, and the arrow keys step through one round only, so a design from round one cannot be put beside one from round three. Moving between screens resets the designer's point of reference, and the labels, marks and earlier ratings on each screen can bias a close call. Every variant in a session has the same pixel size, because the brief fixes the canvas and `add_variant` refuses anything else, so two variants can be laid over each other exactly; the page has no view that does.

## Goals

- The person compares the same detail at the same scale across variants and rounds.
- The person can judge the artwork before seeing which version they preferred earlier.

## Non-goals

- Scoring images or finding differences automatically.
- Aligning elements that moved between two variants.
- A knockout tournament over a shortlist. A later PRD is intended for it; this one is manual pairs.
- A new kind of judgment. Comparing writes nothing; what the person does next uses actions that already exist.

## Open questions

None. Decided on 2026-12-24:

- **How the pair is chosen.** From the inspect screen and from the contact sheet, as in requirements 2 and 3.
- **Whether a preference is stored.** No. After the reveal the view offers the actions that exist: pick or reject (PRD-0007) and add to the survivors (PRD-0006). The session contract does not change.
- **Alignment, zoom and divider steps.** 1 px; Fit and 100%, as on the inspect screen; 10 px a key press and 1 px with Alt, as a region is nudged today.

## Requirements

1. The review page MUST let the person compare any two different variants of one session, from the same round or from different rounds, whether or not either has been judged.
2. The inspect screen MUST offer "Compare with…", which lets the person choose the second variant from any round of the session.
3. On the contact sheet, C MUST mark the focused variant for comparison, and C on a second variant MUST open the compare view for the two. The same MUST be possible with labelled controls.
4. The compare view MUST offer three modes: side by side, switching between the two in place, and one image over the other with a divider the person drags.
5. In every mode the compare view MUST draw both images at the same scale with the same point of the artwork at the same place. After a zoom, a scroll, a swap of sides or a change of mode the two MUST still agree to within 1 px on screen.
6. The compare view MUST offer the zoom levels Fit and 100%.
7. The compare view MUST be usable with the keyboard alone: switch image, move the divider by 10 px or by 1 px with Alt, reset the view and leave. Each control MUST have an accessible name.
8. Leaving the compare view MUST return the person to the screen they came from, with its filter and current variant as they were.
9. In blind mode the compare view MUST assign the two variants to A and B at random and keep that assignment until the person reveals it.
10. Until the reveal, blind mode MUST keep round and variant labels, ratings, flags, marks and provenance out of the visible text, the accessible names, the page title and the address.
11. Blind mode MUST NOT change the pixels of either image.
12. The reveal MUST show the round and variant of each side, such as R1 V-01 and R3 V-01.
13. Viewing, swapping, changing mode and revealing MUST NOT write to the session folder.
14. After the reveal the compare view MUST offer, for each side, the pick and reject of PRD-0007 and the add to survivors of PRD-0006 when the page has them. Each MUST apply to the variant shown on that side and MUST follow its own rules, including the lock on a judged round.
15. If either image fails to load, then the compare view MUST say which side failed, offer to retry or to choose another variant, and offer no comparison controls until both have loaded.
16. The compare view MUST work on the project site, which has no server.

## Success criteria

- Compare two test images that carry registration marks and differ by a shifted headline. Zoom to a corner, change mode and drag the divider: the marks stay aligned and the shift stays visible.
- From the inspect screen of R3 V-01, choose R1 V-01 and compare blind. Before the reveal neither label appears on the page, in its accessible names or in the address. Swap sides and reveal: each label is on the image it belongs to, and no file in the session folder changed.
- Mark two variants on the contact sheet with C, complete the comparison with the keyboard alone and return to the same filter and current variant.
