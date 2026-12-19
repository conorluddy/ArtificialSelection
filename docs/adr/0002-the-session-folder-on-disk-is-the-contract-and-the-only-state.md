---
id: ADR-0002
title: The session folder on disk is the contract and the only state
status: accepted
date: "2026-12-19"
prd: PRD-0001
---

# ADR-0002: The session folder on disk is the contract and the only state

## Context

Two programs with different lifetimes work on a session: the agent, which renders images with whatever tools it likes, and the review page, which records the person's judgments. The server between them ends when the agent session ends. A person may want to commit a session, read its history, or continue it weeks later with a different agent. Conor decided in the porting brief that the folder stays the contract, as it was in VCR.

## Decision

All state is plain files under `<root>/selection/<session>/`: `brief.json`, `references/references.json` with the copied files, and per round `rounds/<NN>/round.json`, `variants/<id>.json` beside each image, and `judgments.json`. Field names are snake_case and timestamps are ISO 8601. Every record carries `schema_version`; this contract starts at 1.0.0 and makes no promise of reading VCR session folders.

A round moves `rendering → ready → judged` and never backwards. The agent's tools write the brief, references, rounds and variants; only the review page's endpoints write judgments and mark a round judged, and a judged round's judgments are locked. Every write validates the whole session afterwards and restores the previous files if it broke a rule. The server holds no session state in memory. One exception is carried over: the person's editable category list lives in the browser's local storage, and only a snapshot travels with each judgment.

## Consequences

- A session survives the server, the host and the agent, and can be committed, diffed and replayed.
- Anything can produce or inspect a session with ordinary file tools, which also means a file can be damaged by hand; every read has to report damage as an actionable error.
- Validating the whole session on each write costs time proportional to its size, including hashing reference files. Sessions are small (tens of images), so this is accepted.
- Changing a record's shape is a contract change and needs a version bump and a decision about old folders.
- The category list does not follow the person to another browser.
