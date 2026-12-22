---
id: ADR-0006
title: The category list is a file in the session folder, and the contract moves to 1.1.0
status: accepted
date: "2026-12-22"
prd: PRD-0003
---

# ADR-0006: The category list is a file in the session folder, and the contract moves to 1.1.0

## Context

ADR-0002 put all session state in the folder with one exception: the person's editable category list (names, guidance, order) stayed in the browser's local storage, keyed by session, and only a snapshot travelled with each judgment. PRD-0003 closes that gap, because the list does not follow the folder to another browser or machine and the agent only sees a category after a judgment has used it. ADR-0002 also says a change to the contract's shape needs a version decision, and ADR-0003 made records strict. The reader already accepts any `1.x` `schema_version`. Folders written at 1.0.0 exist, including the committed `fixtures/demo-session`, and some browsers hold an edited list in local storage.

## Decision

The category list is one file, `<session>/categories.json`: `{ schema_version, categories: [{ id, name, guidance, archived }] }`. The array's order is the category order. The schema is strict and refuses repeated IDs, and repeated names (compared without case) among categories that are not archived; an archived category may share a name with one in use, as the review page already allows. Only the review page's endpoint, `PUT /__selection/sessions/:session/categories`, writes it; like every write, it validates the whole session afterwards and restores the file if a rule broke. The agent's tools never write it. `open_session` and `start_round` return the unarchived categories in order so the agent reads the guidance before it renders.

This closes the local-storage exception in ADR-0002; the rest of ADR-0002 stands, so this ADR does not supersede it.

The contract moves to 1.1.0. The file is optional: a folder without it, which is every 1.0.0 folder, is valid and reads as the built-in default list, and nothing writes the file until the person changes a category. The default list lives in `src/session/contract.ts`, shared by the server and the page. A list found in this browser's local storage is shown when the folder has no file and is written to the folder on the person's next category change, without a prompt; nothing writes local storage any more. A judgment keeps its own category snapshot, unchanged.

## Consequences

- A session's categories go wherever its folder goes, and the agent can design towards guidance written before any judgment uses it.
- The server still holds no state, and ADR-0002's "only state" now has no exception.
- A 1.0.0 folder opens unchanged. A program that only knows 1.0.0 and meets a 1.1.0 folder sees one file it does not expect; nothing else in the folder changed shape.
- The file can be damaged by hand like any other; it is reported with its file and a suggestion, and the tools refuse to write to the session until it is fixed.
- Two browsers editing the list at once: the last write wins, whole-list. Accepted for one person on one machine.
- The quiet carry-over means a list in local storage reaches the folder only when the person next changes a category in that browser; until then another browser shows the defaults.
- The page still reads the old local-storage key. That reader can be removed once old lists are no longer expected, which is a code change, not a contract change.
