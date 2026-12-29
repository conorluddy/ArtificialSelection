---
id: PRD-0013
title: "Say exactly what you mean in a note: reference images and exact colours"
status: approved
date: "2026-12-29"
---

# PRD-0013: Say exactly what you mean in a note: reference images and exact colours

<!-- status: draft | approved | shipped | abandoned -->

## Problem

A note on a region says what is wrong. It runs out of words at "more like *this*": a dog's expression, a line weight, a particular blue. Today the person leaves the review page, gives the agent a file in chat, and the agent calls `add_reference`, which makes the file a guide for every variant of the session instead of a pointer for one region. A colour has the same gap: "a deeper blue" is a guess for the agent, while the person may know the exact value or be able to sample it from another variant.

A reference image is weak when nobody says what about it matters. Beside a note it is not: the region says where, the category says which aspect, and the note says the rest.

## Goals

- The person can show the agent an image for one region, under one category, without leaving the popover.
- The person can give an exact colour in a note and see that colour where the note is shown.
- The agent opens the image and uses the colour as given, knowing what each applies to.

## Non-goals

- Images on the whole-round note (the Send screen).
- Promoting an attached image to a session-wide reference.
- Annotating or cropping an attached image.
- A custom colour picker. The browser's own is used.
- A stored colour field. The colour stays in the note's text.

## Open questions

None. Decided on 2026-12-29:

- **What an image belongs to.** A judgment, beside its note. Not the region, and not the session's `references/`.
- **Where a drop that misses every row goes.** It opens the `+ Add note` form with the image attached. The artwork is not a drop target.
- **Formats.** PNG, JPEG and WebP. No SVG, which can carry scripts.
- **Limits.** 4 images on a judgment, 10 MB each.
- **Where the files and the record live.** This changes the contract, so an ADR for this PRD records the shape and the contract version before code.

## Requirements

Reference images:

1. While a round is `ready`, the region popover MUST let the person attach an image to a category's note, to another judgment's note and to a new separate note, in three ways: pasting from the clipboard while that note is being edited, dropping a file on it, and choosing a file with a labelled button.
2. While a file is dragged over the popover, each row MUST show as a drop target and the row under the pointer MUST be highlighted. A drop on a row MUST attach to that row's judgment. A drop elsewhere on the popover MUST open the separate note form with the image attached. A drop on the artwork MUST attach nothing.
3. The popover MUST show a thumbnail of each attached image under its note, with a control to remove it.
4. A judgment MUST hold at most 4 images. If a fifth is attached, the page MUST refuse it and say why.
5. If a file is not a PNG, JPEG or WebP, or is over 10 MB, then the server MUST refuse it and the page MUST show the reason beside the note.
6. A judgment with an image and no rating and no note MUST be kept.
7. Attached images MUST be saved in the session folder, so they survive a reload, and MUST be locked with the round: once the round is `judged`, the server MUST refuse an upload and the page MUST show the images without the controls to add or remove them.
8. Uploading the same image twice MUST store one file.
9. The session check MUST report a judgment that names an image file which is missing or whose content has changed.
10. When a round is sent, image files in the round that no judgment names MUST be removed.
11. The regions list MUST show how many images each judgment carries.
12. `get_feedback` MUST return, on each judgment that has images, the absolute path and pixel size of each.
13. The server's guidance MUST tell the agent to open an attached image before acting on its judgment, that it is the person's reference for that region under that category, that it is a guide to draw on and not something to copy into the design, and that it ranks with the note it sits beside.
14. A session folder written at contract 1.3.0 or earlier MUST stay valid.
15. The project site, which has no server, MUST keep working: attached images stay in the tab.

Exact colours:

16. While a round is `ready`, each note field in the popover MUST offer a labelled colour control that opens the browser's colour picker. Choosing a colour MUST insert its hex code (`#1E4FBF`) into the note at the cursor.
17. Wherever a note is shown (the popover and the regions list), each six-digit hex code in it MUST be shown with a chip of that colour beside it.
18. The colour MUST be stored only as text in the note. The contract MUST NOT change for it.
19. The server's guidance MUST tell the agent that a hex code in a note is an exact value to use as written.

## Success criteria

- Take a screenshot, paste it into the Imagery note of a region, reload the page: the thumbnail is there. Send the round: `get_feedback` gives the file's path on that judgment and the file opens.
- Drag an image from the desktop over the popover: the rows show as targets; dropping on Colour attaches it there, dropping on the header opens a separate note holding it.
- Try a PDF, an SVG and an 11 MB photo: each is refused with a reason, and the session folder is unchanged.
- Sample a colour from another variant with the picker's eyedropper: its hex code lands in the note with a chip beside it, and the agent's next round uses that value.
- Open the demo session, written before this change: it validates and behaves as before.
