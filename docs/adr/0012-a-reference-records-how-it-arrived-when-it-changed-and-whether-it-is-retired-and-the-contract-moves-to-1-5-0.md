---
id: ADR-0012
title: A reference records how it arrived, when it changed and whether it is retired, and the contract moves to 1.5.0
status: proposed
date: "2026-12-29"
prd: PRD-0014
---

# ADR-0012: A reference records how it arrived, when it changed and whether it is retired, and the contract moves to 1.5.0

<!--
status: proposed | accepted | rejected | superseded | deprecated
Optional frontmatter: prd, supersedes, superseded-by.
Once merged with a status other than `proposed`, the body is frozen. To change the decision,
write a new ADR with `supersedes: ADR-0012`.
-->

## Context

PRD-0014 lets the person add a reference on the review page, turn a variant into one, edit its note, switch its role and retire it, and has the agent told what changed before it renders the next round. The record cannot carry any of that today. A reference in `references/references.json` has one way of arriving, `{ kind: "file", source_path }`, written only by `add_reference`. It has `added_at` and no date for a later change, so "changed since the round was started" cannot be worked out. It cannot be retired. And nothing says whether a note came from the page, so `add_reference` cannot know which notes it must leave alone.

The browser has one route that takes bytes, the note attachments of ADR-0011, and it writes into a round folder that locks when the round is sent. References belong to the session and stay editable after rounds lock, as `categories.json` does.

ADR-0002 says a change to the contract's shape needs a version decision, and ADR-0003 made records strict. Folders written at 1.4.0 and earlier exist, including the committed `fixtures/demo-session`.

## Decision

A reference stays an entry in `references/references.json` beside its copied file. The entry changes in four ways, all optional when read, so every entry written at 1.4.0 or earlier is valid as it is.

`provenance` becomes one of three shapes, told apart by `kind`:

- `{ kind: "file", source_path }`: a file the agent was given. Unchanged.
- `{ kind: "page", file_name }`: an image the person added on the page. `file_name` is the name the browser gave, or null for a paste.
- `{ kind: "variant", session, round, variant_id }`: a variant's image. Written by the page for a variant of this session, and by `add_reference` when the path it is given is the image of a registered variant of any session under the same root. The match is by resolved path. Nothing checks later that the variant still exists or still has those bytes: it says where the file came from, as `source_path` does.

`changed_at` is the time the note, the role or the retirement last changed. Absent means unchanged since `added_at`.

`retired_at` is the time the person retired it, or null. Absent or null means in use. A retired entry keeps its file, and the existing checks (file present, checksum matches) still apply to it.

`set_on_page` lists which of `note` and `role` the person last set on the page. Absent means neither. `add_reference` leaves a role alone when it is listed, and a note alone when it is listed and not empty. `add_reference` never changes `retired_at`.

Whether a reference is new, changed or unchanged for a round is not stored. It is worked out from `added_at` and `changed_at` against the `created_at` of the latest round, so it cannot disagree with the record.

An entry is found by the sha256 of its bytes, across in-use and retired entries, by every route. Today `add_reference` also requires the same source path; that goes. Two entries with the same checksum, which an earlier folder may hold, stay valid: no check forbids them.

The review page writes through three routes, each under the write header:

- `POST …/sessions/:session/references` takes the raw bytes of a PNG, JPEG or WebP of at most 10 MB, with the format read from the bytes, as ADR-0011 does. It adds the entry as `guide` with no note and answers the entry and whether it was created. Bytes that are already a reference store nothing and answer the existing entry. An optional `x-selection-file-name` header carries the browser's name for it, percent-encoded.
- `POST …/sessions/:session/references/from-variant` takes `{ round, variant_id }` as JSON and copies that variant's image, byte for byte.
- `PUT …/sessions/:session/references/:id` takes `{ role, note, retired }` as JSON, sets `changed_at`, and records `note` and `role` in `set_on_page` when they differ from what was stored.

Adding with a role and a note is therefore two requests: the bytes, then the fields. If the second fails, the reference is there as a guide with no note, and the page shows it for editing.

None of these routes look at a round's status, and none write inside `rounds/`.

The file is named after the entry's id, as today. The id is the slug of the file name for a named file, `pasted` for a paste and `r<NN>-<variant>` for a variant, with a number added when taken.

`start_round` returns `references`: every entry in use, with its absolute path, role, note, provenance and `state` (`new`, `changed` or `unchanged`), and `references_retired`: the ids retired since the latest earlier round was started. `get_feedback`, once the round is judged, returns `references_changed`: the entries added, changed or retired since that round was started, each with the same fields and `change` (`added`, `changed` or `retired`). `open_session` keeps returning the references in use.

The contract moves to 1.5.0.

## Consequences

- The person can lay out what the agent should aim at, and change it mid-session, without the chat. The agent has the whole list at each `start_round`, so it does not depend on remembering `open_session`.
- `references.json` now has two writers: the agent's tool and the review page. Both go through the one server process and the same validate-and-restore write, so they cannot interleave within a write, but the later one wins a field. `set_on_page` is what keeps a note the person typed from being replaced by the agent's version of it.
- A second route accepts a binary body from a web page. It carries the same format check, size limit and write header as the first.
- There is no limit on the number of references, and each in-use one is listed on every `start_round`. A session with very many makes that result long.
- A retired reference's file stays on disk. Nothing deletes a reference; a file added by mistake is retired, not removed.
- Adding with a note is not atomic. The cost is a visible reference with no note after a failed second request, which the person can fix where they see it.
- Dropping the source path from the match means the same image given from two paths is one reference, where it was two.
- A 1.4.0 folder opens unchanged, and its references read as files the agent was given, in use and unchanged. A program that only knows 1.4.0 and is strict about fields will refuse a `references.json` whose entries carry the new fields or the new kinds of provenance.
- On the project site the same three writes are answered in the tab and nothing is stored.
