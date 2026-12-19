---
id: ADR-0001
title: One local process speaks MCP over stdio and serves the review page
status: accepted
date: "2026-12-19"
prd: PRD-0001
---

# ADR-0001: One local process speaks MCP over stdio and serves the review page

## Context

VCR's studio reached the agent through a CLI and a skill, and reached the person through a separate, detached HTTP server that the CLI started. Each agent host had to be taught the CLI by its own skill mechanism, and the detached server outlived the conversation that started it. Conor decided in the porting brief that the standalone tool is an MCP server, published to npm and started by the host with `npx`, and that one process does both jobs.

## Decision

The package ships one `bin`. The host starts it over stdio; that process speaks MCP to the agent and serves the built review page and the session endpoints to the person's browser on `127.0.0.1`. It prefers a default port and falls back to a free one, and `open_session` reports the real URL. Sessions live under one root directory: the `--root` argument or `ARTIFICIAL_SELECTION_ROOT` if given, otherwise the directory the server was started in. There is no CLI command surface and no skill; the procedure reaches the agent through the server's instructions, tool descriptions and tool results.

The code keeps three layers so this stays a packaging decision: `src/session` (records, rules, reading and writing the folder) imports from neither `src/server` (HTTP) nor `src/mcp` (tools).

## Consequences

- Any MCP host can run a session with one configuration line, and the agent cannot write a malformed record because the tools take typed input.
- The review page dies with the agent session. The page has to cope with the server going away, and reopening must rebuild everything from the files.
- Each agent session starts its own server, so two can run at once on different ports; a URL is only valid for the session that reported it.
- stdout belongs to the MCP transport. Nothing else may write to it; logs go to stderr.
- Hosts differ in how long a tool call may block (ADR-0004) and in the directory they start servers in; desktop hosts need the root set explicitly.
- A CLI or another wrapper can be added later over `src/session` without touching the other two layers.
