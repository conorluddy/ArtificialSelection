---
id: PRD-0006
title: Keep a survivor across rounds
status: draft
date: "2026-12-24"
---

# PRD-0006: Keep a survivor across rounds

<!-- status: draft | approved | shipped | abandoned -->

## Problem

By round five the designer suspects that round two was better. Finding the exact earlier image requires leaving the current sheet, and asking the agent to remake it risks losing the detail that made it work.

## Goals

- Keep the best design so far visible as an unchanged benchmark. Let the person finish with it even after several more rounds.

## Non-goals

- Automatically promoting the highest rating, generating variations, or treating the benchmark as a required parent.

## Open questions

- Should a session have one reigning design or several? [ASSUMPTION: confirm] Start with one survivor per session.

## Requirements

1. From a ready or judged round, the person MUST be able to designate a variant as the survivor, replace it or clear the designation. The page MUST show the source round and variant together, because variant IDs recur.
2. The contact sheet MUST show the survivor alongside new work. If it already appears on that sheet, the page MUST label the existing tile once. Carrying it forward MUST consume no rendering slot and MUST leave the round count unchanged.
3. Inspect and export MUST use the original image, with the original judgments available in context. Changing the designation MUST NOT alter a judged round, duplicate a judgment or record a new rating.
4. Reopening the session MUST restore the current survivor. The agent MUST receive its identity and image location when opening the session and starting a round, with guidance that it is a benchmark unless explicitly selected as a source.
5. The person MUST be able to choose the survivor as the final result and communicate its exact identity to the agent without requesting another render. Simply pinning it MUST NOT end the session.
6. If the original is unavailable, the page MUST identify the missing source and offer recovery or clearing. It MUST NOT silently substitute a newer variant with the same ID.

## Success criteria

- Pin R1/V02, then render a full R2 including a different V02. Both images are visible. Reopen and verify that exporting the survivor yields the original R1/V02 bytes.
- Replace the survivor, clear it and reopen. The earlier judged files remain byte-for-byte unchanged.
- Choose R1/V02 over all of R3. The agent can name that exact winner and finish without opening R4.
