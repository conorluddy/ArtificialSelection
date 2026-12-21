---
id: ADR-0004
title: get_feedback waits a bounded time and returns pending
status: accepted
date: "2026-12-19"
prd: PRD-0001
---

# ADR-0004: get_feedback waits a bounded time and returns pending

## Context

After `ready_round` the agent has nothing to do until the person has judged the round, which takes minutes. VCR's CLI blocked for up to 15 minutes. An MCP tool call that long is not portable. Checked on 2026-12-19 against the hosts' own documentation: Codex's `tool_timeout_sec` defaults to 60 seconds, and whether progress notifications extend it is not documented; Claude Code has no per-request timer for stdio servers, aborts after 30 minutes without a response or progress notification, and moves a call still running after 2 minutes to the background; Claude Desktop is reported, not documented, to stop at about 60 seconds. The MCP specification (revision 2026-07-28) lets a client reset its timeout on progress but requires none to. Its tasks extension would fit, but the SDK marks it experimental and host support is not established.

## Decision

`get_feedback` takes `wait_seconds`, default 25 and at most 50. It waits that long for the round to be judged, watching the session folder. If the person sends the round in time it returns the judgments. Otherwise it returns `status: "pending"`, which is a normal result and not an error, with text telling the agent to call again or to stop and let the person say when they have sent it. While waiting it sends a progress notification about every 10 seconds when the client supplied a progress token. The wait ends early if the client cancels.

## Consequences

- It works on every host at default settings: the longest call is under Codex's 60 seconds whether or not progress extends the timeout.
- A long review costs the agent one short tool call every 25 to 50 seconds, or none if it hands the turn back to the person. Each pending result spends a few tokens.
- The values are tied to today's host defaults. If Codex's default changes or tasks become widely supported, this ADR should be superseded rather than the limits quietly raised.
- Nothing is lost when a wait ends: the state is in the session folder, so the next call, or a different agent, picks it up.
