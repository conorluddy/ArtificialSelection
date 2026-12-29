---
id: ADR-0011
title: "A note's reference images are files in the round folder, and the contract moves to 1.4.0"
status: proposed
date: "2026-12-29"
prd: PRD-0013
---

# ADR-0011: A note's reference images are files in the round folder, and the contract moves to 1.4.0

<!--
status: proposed | accepted | rejected | superseded | deprecated
Optional frontmatter: prd, supersedes, superseded-by.
Once merged with a status other than `proposed`, the body is frozen. To change the decision,
write a new ADR with `supersedes: ADR-0011`.
-->

## Context

PRD-0013 lets the person attach an image to a note in the region popover, so "more like this" can be shown instead of described. Three things the session does not have today are needed. The browser cannot send bytes: the HTTP API takes JSON only, and the one way a file enters a session is `add_reference`, which the agent calls with a path. A judgment cannot name a file: ADR-0003 made records strict, and a judgment holds a rating, a note and a category. And `get_feedback` has nowhere to say where such a file is.

The session's `references/` folder is not the place. A reference there has a role, `fixed` or `guide`, for every variant of every round, and its manifest is written by the agent's tool. An image beside a note is the person's pointer for one region under one category, in one round, and must lock with that round's judgments.

ADR-0002 says a change to the contract's shape needs a version decision. Folders written at 1.3.0 and earlier exist, including the committed `fixtures/demo-session`.

## Decision

An attached image is a file in the round folder, `rounds/<NN>/attachments/<sha256>.<png|jpg|webp>`, named by the sha256 of its bytes. The format comes from the bytes, not from a name or a content type the browser sends. SVG is refused: it can carry scripts.

A judgment in `judgments.json` gains `attachments`: an array of `{ file, width_px, height_px }`, at most 4, with no file named twice on one judgment. `file` is the name inside `attachments/`. The field is optional when read: a judgment without it, which is every judgment written at 1.3.0 or earlier, has none.

The review page writes in two steps. `POST …/rounds/:NN/attachments` takes the raw bytes, at most 10 MB, under the same write header as every other write, and answers `{ file, width_px, height_px }`. It is refused unless the round is `ready`. The same bytes give the same name, so sending them twice stores one file. The judgment then names the file through the existing judgments endpoint, as part of the whole file. `GET …/rounds/:NN/attachments/:file` serves it, as variant images are served.

Two rules join the session check: a file a judgment names must exist in the round's `attachments/` (`STUDIO_ATTACHMENT_MISSING`), and its content must hash to its name (`STUDIO_ATTACHMENT_CHANGED`). A file that no judgment names is allowed while the round is `ready`, because an upload comes before the judgment that names it and a removed image leaves its file behind. A ready round keeps at most 16 such files: storing another removes the oldest beyond that, so abandoned uploads do not pile up. Sending the round removes all the files nothing names, so a judged round holds exactly the images its judgments cite.

The agent's tools never write attachments. `get_feedback` returns each attachment with the absolute path of its file, on the judgment it belongs to.

The contract moves to 1.4.0.

## Consequences

- The person can show an image for one region without leaving the page, and the agent knows what it is a reference for: the region, the category and the note it sits beside.
- No manifest and no id for an attachment. The name is the checksum, so an upload is safe to repeat and the integrity check needs nothing stored beside the file.
- The HTTP API now accepts a binary body on one route. It is bound to loopback and guarded by the write header like the others, but it is the first route through which a web page can put bytes it chose on disk, so the format check and the size limit are part of the contract.
- `attachments/` holds records, unlike `crops/` beside it, which is derived and safe to delete. Deleting a cited attachment makes the session invalid.
- Every write validates the whole session, which now hashes each attachment file. A round can hold up to 40 MB per judgment; in practice a few screenshots.
- Between an upload and the save that names it, or after an image is removed from a note, a file nothing names sits in the round folder until the round is sent or sixteen newer ones have arrived. A judgment that names a file removed that way is refused, and the image must be attached again.
- A 1.3.0 folder opens unchanged. A program that only knows 1.3.0 and is strict about fields will refuse a `judgments.json` whose judgments carry `attachments`.
- An attachment belongs to one judgment in one round. Making it a session-wide reference, or attaching one to the round note, is left to later work.
