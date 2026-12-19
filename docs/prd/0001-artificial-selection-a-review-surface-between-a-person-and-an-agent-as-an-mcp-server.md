---
id: PRD-0001
title: "Artificial Selection: a review surface between a person and an agent, as an MCP server"
status: draft
date: "2026-12-19"
---

# PRD-0001: Artificial Selection: a review surface between a person and an agent, as an MCP server

<!-- status: draft | approved | shipped | abandoned -->

## Problem

A person iterating on a static design (a poster, a card, a title still) with an agent has no shared surface. The agent can render variants, but the person has to describe what they think of each one in chat, and the agent has to guess which part of which image a remark is about. VCR's studio solved this with a review page and a session folder, but it only exists inside VCR, a video harness with a tool catalogue, rule sets and a plugin build that a person who only wants design review does not need. It also reaches the agent through a CLI and a skill, which every host has to be taught separately.

## Goals

- A person and an agent on any MCP host can take a design through several rounds in one conversation: the agent renders, the person marks, rates and notes, the agent responds to exactly those judgments.
- Installing it is one line in the host's MCP configuration. Nothing is built, cloned or configured by hand.
- A session can be closed and reopened, by the same or another agent, and continue from the files alone.
- The agent learns the procedure from the server at the moment it needs it, without a skill.

## Non-goals

- Rendering. The tool makes no images and never calls a model.
- Hosting, sync or multi-person review. It runs on the person's machine for one person.
- Motion or video rounds.
- A command-line interface. The session core stays usable by one later, but none ships.
- Safe-zone checking, picking a variant into another tool's brief, and inspiration libraries, all of which depended on VCR.

## Open questions

- **Region crops in feedback.** `get_feedback` could return the marked regions as images. It needs an image library in the server. Options: leave out (current), or add as an optional result.
- **Where categories live.** The person's category list is kept in the browser, keyed by session; only a snapshot travels with each judgment. Options: keep (current), or move into the session folder so it survives a change of browser.
- **Final package name.** `artificialselection` was chosen by Conor on 2026-12-19; `artificial-studio` clashed with an existing product at artificialstudio.ai.

## Requirements

1. When the agent calls `open_session` with a session name and a brief, the server MUST create `<root>/selection/<session>/brief.json` and return the session path and the review URL. Calling it again with the same brief MUST change nothing; a different brief for the same name MUST be refused.
2. When the agent calls `start_round`, the server MUST create the next round in `rendering` and return the folder to write images into. If the latest round is not `judged`, it MUST refuse and say which call unblocks it.
3. When the agent calls `add_variant` with an image path, the server MUST write the variant record itself, MUST copy an image from outside the round folder into it, and MUST refuse an image that is missing, is not a PNG, JPEG or WebP, or does not match the brief's canvas size.
4. When the agent calls `ready_round` with a summary, the server MUST validate the whole session and move the round to `ready`; on any validation problem it MUST leave every file as it was.
5. While a round is `rendering` or `ready`, the review page MUST show new variants and status changes within 2 seconds without a reload.
6. While a round is `ready`, the review page MUST let the person mark regions, rate them 1 to 5, write notes, and send the round with an optional note; each judgment MUST reach `judgments.json` without a separate save action.
7. When the person sends a round, the server MUST set it to `judged` and lock its judgments; later writes to that round MUST be refused.
8. When the agent calls `get_feedback`, the server MUST return the latest round's judgments with the rules for acting on them, or a `pending` status if the round is not yet judged, within the wait the agent asked for.
9. Every tool failure MUST be returned as `{ code, message, retryable }` with a message that says what to do next.
10. If a session file is missing, unparseable or breaks a rule, then the server MUST report the file, the location in it and a suggested fix, and the review page MUST show that instead of a blank screen.
11. The server MUST accept review-page requests only on `127.0.0.1`, only with a matching `Host` header, and writes only with the custom header that forces a browser preflight.
12. If the sessions root is not a usable directory, then the server MUST fail with a message that says how to set it.
13. If the preferred port is taken, then the server MUST listen on a free one and report the real URL.
14. The published package MUST contain the built review page, so that `npx` runs it with no build step.

## Success criteria

- The end-to-end test takes a session through two rounds over MCP with a real MCP client and a real browser, and every round-two variant names the judgments it responds to.
- Conor runs a real session from an MCP host with the local build: opens the URL, judges, sends, and the agent receives the judgments.
- `pnpm pack` produces a tarball that starts with `npx` and serves the review page.
- A case-insensitive search for `vcr` in the repository finds nothing unexplained.
